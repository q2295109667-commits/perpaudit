import * as ed25519 from "@noble/ed25519";
import { keccak_256 } from "@noble/hashes/sha3";
import * as secp from "@noble/secp256k1";
import { describe, expect, it } from "vitest";
import {
  base64UrlDecode,
  buildClaimMessage,
  bytesToHex,
  createWorker,
  handleClaimRequest,
  hashPersonalMessage,
  MIN_PAYMENT_AMOUNT,
  OFFICIAL_USDC,
  TRANSFER_TOPIC,
  type Env,
  type LicensePayload,
  type SupportedChainId,
} from "../src/index";

const MERCHANT_WALLET = "0x1111111111111111111111111111111111111111";
const OTHER_WALLET = "0x2222222222222222222222222222222222222222";
const FAKE_USDC = "0x9999999999999999999999999999999999999999";

const BUYER_PRIV_KEY =
  "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ATTACKER_PRIV_KEY =
  "0xfedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

const SAMPLE_TX_HASH =
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SAMPLE_TX_HASH_MIXED =
  "0xAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa";

function addressFromPrivateKey(privHex: string): string {
  const clean = privHex.startsWith("0x") ? privHex.slice(2) : privHex;
  const uncompressed = secp.getPublicKey(clean, false); // 65 bytes
  const hash = keccak_256(uncompressed.subarray(1));
  return "0x" + bytesToHex(hash.subarray(12)).toLowerCase();
}

async function personalSign(
  message: string,
  privHex: string,
  useZeroOneV = false,
): Promise<string> {
  const clean = privHex.startsWith("0x") ? privHex.slice(2) : privHex;
  const msgHash = hashPersonalMessage(message);
  const sig = await secp.signAsync(msgHash, clean, { lowS: true });
  const compact = sig.toCompactRawBytes();
  const v = useZeroOneV ? sig.recovery : sig.recovery + 27;
  return "0x" + bytesToHex(compact) + v.toString(16).padStart(2, "0");
}

function padAddressTopic(address: string): string {
  return "0x" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

function encodeUint256Data(amount: bigint): string {
  return "0x" + amount.toString(16).padStart(64, "0");
}

function createInMemoryKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    async get(key: string) {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}

function makeEnv(ed25519PrivHex: string, kv: KVNamespace = createInMemoryKv()): Env {
  return {
    CLAIMED_TXS: kv,
    MERCHANT_WALLET,
    ED25519_PRIVATE_KEY: ed25519PrivHex,
    ALLOWED_ORIGIN: "*",
  };
}

interface MockRpcOptions {
  status?: string;
  txBlock?: bigint;
  latestBlock?: bigint;
  from?: string;
  tokenAddress?: string;
  to?: string;
  amount?: bigint;
  receiptNull?: boolean;
  removed?: boolean;
  dataOverride?: string;
}

function createMockFetch(opts: MockRpcOptions = {}): typeof fetch {
  const {
    status = "0x1",
    txBlock = 100n,
    latestBlock = 115n, // 16 confirmations (115 - 100 + 1 = 16)
    from = addressFromPrivateKey(BUYER_PRIV_KEY),
    tokenAddress = OFFICIAL_USDC[8453],
    to = MERCHANT_WALLET,
    amount = MIN_PAYMENT_AMOUNT,
    receiptNull = false,
    removed = false,
    dataOverride,
  } = opts;

  return (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const reqBody = JSON.parse(String(init?.body || "{}")) as {
      method: string;
      id: number;
    };

    if (reqBody.method === "eth_blockNumber") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: reqBody.id,
          result: "0x" + latestBlock.toString(16),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (reqBody.method === "eth_getTransactionReceipt") {
      const receipt = receiptNull
        ? null
        : {
            status,
            blockNumber: "0x" + txBlock.toString(16),
            from,
            logs: [
              {
                address: tokenAddress,
                removed,
                topics: [
                  TRANSFER_TOPIC,
                  padAddressTopic(from),
                  padAddressTopic(to),
                ],
                data: dataOverride ?? encodeUint256Data(amount),
              },
            ],
          };

      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: reqBody.id,
          result: receipt,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: reqBody.id,
        error: { code: -32601, message: `Unsupported method: ${reqBody.method}` },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
}

function makeClaimRequest(body: unknown): Request {
  return new Request("https://perpaudit-license.example.workers.dev/api/claim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function generateTestEd25519Keypair() {
  const privBytes = ed25519.utils.randomPrivateKey();
  const pubBytes = await ed25519.getPublicKeyAsync(privBytes);
  return {
    privBytes,
    privHex: bytesToHex(privBytes),
    pubBytes,
  };
}

async function verifyIssuedLicense(
  licenseKey: string,
  pubBytes: Uint8Array,
): Promise<{ valid: boolean; payload: LicensePayload }> {
  const parts = licenseKey.split(".");
  expect(parts).toHaveLength(3);
  expect(parts[0]).toBe("PA1");

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const signingInput = encoder.encode(`PA1.${parts[1]}`);
  const sigBytes = base64UrlDecode(parts[2]);
  const valid = await ed25519.verifyAsync(sigBytes, signingInput, pubBytes);
  const payload = JSON.parse(decoder.decode(base64UrlDecode(parts[1]))) as LicensePayload;
  return { valid, payload };
}

describe("PerpAudit Cloudflare Worker", () => {
  it("handles GET /api/health and OPTIONS CORS preflight", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const worker = createWorker(createMockFetch());

    const healthRes = await worker.fetch!(
      new Request("https://perpaudit-license.example.workers.dev/api/health"),
      env,
      {} as ExecutionContext,
    );
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson).toEqual({
      ok: true,
      service: "perpaudit-license-worker",
      chains: [8453, 42161, 137],
    });
    expect(healthRes.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const preflightRes = await worker.fetch!(
      new Request("https://perpaudit-license.example.workers.dev/api/claim", {
        method: "OPTIONS",
      }),
      env,
      {} as ExecutionContext,
    );
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get("Access-Control-Allow-Methods")).toContain("POST");
  });

  it("1. issues a valid Ed25519 PA1 license key for Base USDC 19.00 transfer", async () => {
    const { privHex, pubBytes } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH_MIXED, signature: sig }),
      env,
      createMockFetch({ tokenAddress: OFFICIAL_USDC[8453], from: buyer }),
      () => 1766628000,
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.ok).toBe(true);
    expect(data.reused).toBe(false);
    expect(data.wallet).toBe(buyer);
    expect(data.chainId).toBe(8453);
    expect(data.txHash).toBe(SAMPLE_TX_HASH);

    const { valid, payload } = await verifyIssuedLicense(String(data.licenseKey), pubBytes);
    expect(valid).toBe(true);
    expect(payload).toEqual({
      v: 1,
      tier: "pro",
      chain: 8453,
      tx: SAMPLE_TX_HASH,
      wallet: buyer,
      iat: 1766628000,
    });
  });

  it("supports recovery id 0/1 signatures in addition to 27/28", async () => {
    const { privHex, pubBytes } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const sig = await personalSign(
      buildClaimMessage(8453, SAMPLE_TX_HASH),
      BUYER_PRIV_KEY,
      true,
    );

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ tokenAddress: OFFICIAL_USDC[8453], from: buyer }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    const { valid } = await verifyIssuedLicense(String(data.licenseKey), pubBytes);
    expect(valid).toBe(true);
  });

  it("2. rejects fake USDC contract address (400)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ tokenAddress: FAKE_USDC }),
    );

    expect(res.status).toBe(400);
    const data = (await res.json()) as { ok: boolean; error: string };
    expect(data.ok).toBe(false);
    expect(data.error).toMatch(/official Circle native USDC/i);
  });

  it("3. rejects insufficient amount 18.99 USDC (400)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ tokenAddress: OFFICIAL_USDC[8453], amount: 18990000n }),
    );

    expect(res.status).toBe(400);
    const data = (await res.json()) as { ok: boolean; error: string };
    expect(data.ok).toBe(false);
    expect(data.error).toMatch(/Insufficient USDC/i);
  });

  it("4. rejects unconfirmed tx (confirmations < 3 on Base) and reverted tx (status 0x0) (400)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const unconfirmedRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ txBlock: 100n, latestBlock: 101n }), // 2 confirmations (< 3)
    );
    expect(unconfirmedRes.status).toBe(400);
    const unconfirmedJson = (await unconfirmedRes.json()) as { ok: boolean; error: string };
    expect(unconfirmedJson.ok).toBe(false);
    expect(unconfirmedJson.error).toMatch(/Insufficient confirmations \(2\/3\)/i);

    const revertedRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ status: "0x0" }),
    );
    expect(revertedRes.status).toBe(400);
    const revertedJson = (await revertedRes.json()) as { ok: boolean; error: string };
    expect(revertedJson.ok).toBe(false);
    expect(revertedJson.error).toMatch(/reverted/i);
  });

  it("5. rejects transfer to wrong recipient wallet (400)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ to: OTHER_WALLET }),
    );

    expect(res.status).toBe(400);
    const data = (await res.json()) as { ok: boolean; error: string };
    expect(data.ok).toBe(false);
  });

  it("6. rejects mismatched personal_sign signer (attacker claiming victim txHash) (403)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const attackerSig = await personalSign(
      buildClaimMessage(8453, SAMPLE_TX_HASH),
      ATTACKER_PRIV_KEY,
    );

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: attackerSig }),
      env,
      createMockFetch({ from: buyer }),
    );

    expect(res.status).toBe(403);
    const data = (await res.json()) as { ok: boolean; error: string };
    expect(data.ok).toBe(false);
    expect(data.error).toMatch(/does not match/i);
  });

  it("7. idempotently returns original licenseKey when same wallet re-claims (200, reused: true)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const kv = createInMemoryKv();
    const env = makeEnv(privHex, kv);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const firstRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({ from: buyer }),
      () => 1766628000,
    );
    expect(firstRes.status).toBe(200);
    const firstData = (await firstRes.json()) as {
      ok: boolean;
      licenseKey: string;
      reused: boolean;
    };
    expect(firstData.reused).toBe(false);

    // Second claim should succeed purely from KV without calling RPC.
    const failingFetch = (async () => {
      throw new Error("RPC should not be called on idempotent recovery");
    }) as typeof fetch;

    const secondRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH_MIXED, signature: sig }),
      env,
      failingFetch,
      () => 1766629999,
    );
    expect(secondRes.status).toBe(200);
    const secondData = (await secondRes.json()) as {
      ok: boolean;
      licenseKey: string;
      reused: boolean;
      wallet: string;
    };
    expect(secondData.ok).toBe(true);
    expect(secondData.reused).toBe(true);
    expect(secondData.wallet).toBe(buyer);
    expect(secondData.licenseKey).toBe(firstData.licenseKey);
  });

  it("8. rejects different wallet trying to re-claim already-claimed txHash (409)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const kv = createInMemoryKv();
    const env = makeEnv(privHex, kv);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const buyerSig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);
    const attackerSig = await personalSign(
      buildClaimMessage(8453, SAMPLE_TX_HASH),
      ATTACKER_PRIV_KEY,
    );

    const firstRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: buyerSig }),
      env,
      createMockFetch({ from: buyer }),
    );
    expect(firstRes.status).toBe(200);

    const conflictRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: attackerSig }),
      env,
      createMockFetch({ from: buyer }),
    );
    expect(conflictRes.status).toBe(409);
    const conflictData = (await conflictRes.json()) as { ok: boolean; error: string };
    expect(conflictData.ok).toBe(false);
    expect(conflictData.error).toMatch(/already claimed/i);
  });

  it("9. rejects invalid chainId and malformed txHash (400)", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const sig = await personalSign(buildClaimMessage(1, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const badChainRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 1, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch(),
    );
    expect(badChainRes.status).toBe(400);

    const badTxRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: "0x1234", signature: sig }),
      env,
      createMockFetch(),
    );
    expect(badTxRes.status).toBe(400);
  });

  it.each<SupportedChainId>([42161, 137])(
    "10. passes happy path on chainId %i (Arbitrum One / Polygon PoS)",
    async (chainId) => {
      const { privHex, pubBytes } = await generateTestEd25519Keypair();
      const env = makeEnv(privHex);
      const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
      const sig = await personalSign(buildClaimMessage(chainId, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

      const res = await handleClaimRequest(
        makeClaimRequest({ chainId, txHash: SAMPLE_TX_HASH, signature: sig }),
        env,
        createMockFetch({
          tokenAddress: OFFICIAL_USDC[chainId],
          from: buyer,
          amount: 20000000n, // 20 USDC (>= 19 USDC)
        }),
      );

      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        ok: boolean;
        licenseKey: string;
        chainId: number;
      };
      expect(data.ok).toBe(true);
      expect(data.chainId).toBe(chainId);

      const { valid, payload } = await verifyIssuedLicense(data.licenseKey, pubBytes);
      expect(valid).toBe(true);
      expect(payload.chain).toBe(chainId);
      expect(payload.wallet).toBe(buyer);
    },
  );

  it("11. enforces Polygon 16-block confirmation threshold (10 rejected, 16 accepted)", async () => {
    const { privHex, pubBytes } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const sig = await personalSign(buildClaimMessage(137, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const lowRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 137, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({
        tokenAddress: OFFICIAL_USDC[137],
        from: buyer,
        txBlock: 100n,
        latestBlock: 109n, // 10 confirmations (< 16)
      }),
    );
    expect(lowRes.status).toBe(400);
    const lowJson = (await lowRes.json()) as { ok: boolean; error: string };
    expect(lowJson.ok).toBe(false);
    expect(lowJson.error).toMatch(/Insufficient confirmations \(10\/16\)/i);

    const okRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 137, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({
        tokenAddress: OFFICIAL_USDC[137],
        from: buyer,
        txBlock: 100n,
        latestBlock: 115n, // 16 confirmations (== 16)
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean; licenseKey: string };
    expect(okJson.ok).toBe(true);
    const { valid } = await verifyIssuedLicense(okJson.licenseKey, pubBytes);
    expect(valid).toBe(true);
  });

  it("12. skips reorged logs (removed: true) and rejects malformed log.data length !== 66", async () => {
    const { privHex } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);

    const removedRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({
        tokenAddress: OFFICIAL_USDC[8453],
        from: buyer,
        removed: true,
      }),
    );
    expect(removedRes.status).toBe(400);
    const removedJson = (await removedRes.json()) as { ok: boolean; error: string };
    expect(removedJson.error).toMatch(/No official Circle native USDC Transfer/i);

    const shortDataRes = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      createMockFetch({
        tokenAddress: OFFICIAL_USDC[8453],
        from: buyer,
        dataOverride: "0x121eac0", // not 66 chars (32-byte ABI uint256)
      }),
    );
    expect(shortDataRes.status).toBe(400);
  });

  it("13. falls back to secondary RPC when primary returns HTTP 429", async () => {
    const { privHex, pubBytes } = await generateTestEd25519Keypair();
    const env = makeEnv(privHex);
    const buyer = addressFromPrivateKey(BUYER_PRIV_KEY);
    const sig = await personalSign(buildClaimMessage(8453, SAMPLE_TX_HASH), BUYER_PRIV_KEY);
    const baseMock = createMockFetch({ tokenAddress: OFFICIAL_USDC[8453], from: buyer });
    const seenUrls: string[] = [];

    const flakyFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes("base-rpc.publicnode.com")) {
        return new Response("Too Many Requests", { status: 429 });
      }
      return baseMock(input, init);
    }) as typeof fetch;

    const res = await handleClaimRequest(
      makeClaimRequest({ chainId: 8453, txHash: SAMPLE_TX_HASH, signature: sig }),
      env,
      flakyFetch,
    );
    expect(res.status).toBe(200);
    expect(seenUrls.some((u) => u.includes("base-rpc.publicnode.com"))).toBe(true);
    expect(seenUrls.some((u) => u.includes("1rpc.io/base"))).toBe(true);
    const data = (await res.json()) as { ok: boolean; licenseKey: string };
    expect(data.ok).toBe(true);
    const { valid } = await verifyIssuedLicense(data.licenseKey, pubBytes);
    expect(valid).toBe(true);
  });
});
