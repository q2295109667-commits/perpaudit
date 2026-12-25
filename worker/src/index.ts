import * as ed25519 from "@noble/ed25519";
import { keccak_256 } from "@noble/hashes/sha3";
import * as secp from "@noble/secp256k1";

export type SupportedChainId = 8453 | 42161 | 137;

export const SUPPORTED_CHAINS: readonly SupportedChainId[] = [8453, 42161, 137] as const;

// Official Circle native USDC contracts (hardcoded allowlist; never trust token name/symbol).
export const OFFICIAL_USDC: Record<SupportedChainId, string> = {
  8453: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // Base
  42161: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", // Arbitrum One
  137: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // Polygon PoS
};

export const DEFAULT_RPC_URLS: Record<SupportedChainId, string> = {
  8453: "https://base-rpc.publicnode.com",
  42161: "https://arbitrum-one-rpc.publicnode.com",
  137: "https://polygon-bor-rpc.publicnode.com",
};

export const FALLBACK_RPC_URLS: Record<SupportedChainId, readonly string[]> = {
  8453: [
    "https://base-rpc.publicnode.com",
    "https://1rpc.io/base",
    "https://base.drpc.org",
    "https://mainnet.base.org",
  ],
  42161: [
    "https://arbitrum-one-rpc.publicnode.com",
    "https://1rpc.io/arb",
    "https://arbitrum.drpc.org",
    "https://arb1.arbitrum.io/rpc",
  ],
  137: [
    "https://polygon-bor-rpc.publicnode.com",
    "https://1rpc.io/matic",
    "https://polygon.drpc.org",
  ],
};

// ERC-20 Transfer(address,address,uint256)
export const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

// 19.00 USDC (6 decimals)
export const MIN_PAYMENT_AMOUNT = 19000000n;

// Minimum block confirmations required per chain (inclusive: latest - txBlock + 1 >= threshold)
export const MIN_CONFIRMATIONS: Record<SupportedChainId, bigint> = {
  8453: 3n,  // Base
  42161: 3n, // Arbitrum One
  137: 16n,  // Polygon PoS
};

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const SIGNATURE_REGEX = /^0x[0-9a-fA-F]{130}$/;
const ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;
const TOPIC_HEX_REGEX = /^0x[0-9a-fA-F]{64}$/;
const HEX_DATA_REGEX = /^0x[0-9a-fA-F]+$/;

export interface Env {
  CLAIMED_TXS: KVNamespace;
  MERCHANT_WALLET: string;
  ED25519_PRIVATE_KEY: string;
  BASE_RPC_URL?: string;
  ARBITRUM_RPC_URL?: string;
  POLYGON_RPC_URL?: string;
  ALLOWED_ORIGIN?: string;
}

export interface ClaimRequestBody {
  chainId?: unknown;
  txHash?: unknown;
  signature?: unknown;
}

export interface ClaimRecord {
  wallet: string;
  licenseKey: string;
  chainId: SupportedChainId;
  txHash: string;
  claimedAt: number;
}

export interface LicensePayload {
  v: 1;
  tier: "pro";
  chain: SupportedChainId;
  tx: string;
  wallet: string;
  iat: number;
}

interface RpcLog {
  address?: string;
  topics?: string[];
  data?: string;
  removed?: boolean;
}

interface RpcReceipt {
  status?: string;
  blockNumber?: string;
  from?: string;
  logs?: RpcLog[];
}

interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: number;
  result?: T;
  error?: { code?: number; message?: string };
}

export function isSupportedChainId(value: unknown): value is SupportedChainId {
  return value === 8453 || value === 42161 || value === 137;
}

export function buildClaimMessage(chainId: number, txHashLower: string): string {
  return `PerpAudit Pro License Claim\nChainID: ${chainId}\nTxHash: ${txHashLower}`;
}

export function buildKvKey(chainId: SupportedChainId, txHashLower: string): string {
  return `claim:${chainId}:${txHashLower}`;
}

export function getRpcUrl(env: Env, chainId: SupportedChainId): string {
  if (chainId === 8453) return env.BASE_RPC_URL?.trim() || DEFAULT_RPC_URLS[8453];
  if (chainId === 42161) return env.ARBITRUM_RPC_URL?.trim() || DEFAULT_RPC_URLS[42161];
  return env.POLYGON_RPC_URL?.trim() || DEFAULT_RPC_URLS[137];
}

export function getRpcUrls(env: Env, chainId: SupportedChainId): string[] {
  const custom =
    chainId === 8453
      ? env.BASE_RPC_URL?.trim()
      : chainId === 42161
        ? env.ARBITRUM_RPC_URL?.trim()
        : env.POLYGON_RPC_URL?.trim();
  const candidates = custom ? [custom, ...FALLBACK_RPC_URLS[chainId]] : [...FALLBACK_RPC_URLS[chainId]];
  return Array.from(new Set(candidates.filter(Boolean)));
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + "=".repeat(padding));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error("Invalid hex string");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function parseEd25519PrivateKey(raw: string): Uint8Array {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("ED25519_PRIVATE_KEY is empty");
  }

  const withoutPrefix =
    trimmed.startsWith("0x") || trimmed.startsWith("0X") ? trimmed.slice(2) : trimmed;

  let bytes: Uint8Array;
  if (/^[0-9a-fA-F]{64}$/.test(withoutPrefix)) {
    bytes = hexToBytes(withoutPrefix);
  } else {
    try {
      bytes = base64UrlDecode(trimmed);
    } catch {
      throw new Error("ED25519_PRIVATE_KEY must be a 64-char hex or base64url 32-byte seed");
    }
  }

  if (bytes.length !== 32) {
    throw new Error(`ED25519_PRIVATE_KEY must decode to 32 bytes (got ${bytes.length})`);
  }

  return bytes;
}

export function hashPersonalMessage(message: string): Uint8Array {
  const encoder = new TextEncoder();
  const messageBytes = encoder.encode(message);
  const prefixBytes = encoder.encode(`\x19Ethereum Signed Message:\n${messageBytes.length}`);
  const combined = new Uint8Array(prefixBytes.length + messageBytes.length);
  combined.set(prefixBytes, 0);
  combined.set(messageBytes, prefixBytes.length);
  return keccak_256(combined);
}

export function recoverPersonalSignAddress(message: string, signatureHex: string): string {
  if (!SIGNATURE_REGEX.test(signatureHex)) {
    throw new Error("Malformed signature hex");
  }

  const sigBytes = hexToBytes(signatureHex);
  const compact = sigBytes.subarray(0, 64);
  const v = sigBytes[64];

  let recId: number;
  if (v === 27 || v === 28) {
    recId = v - 27;
  } else if (v === 0 || v === 1) {
    recId = v;
  } else {
    throw new Error(`Unsupported signature recovery id: ${v}`);
  }

  const msgHash = hashPersonalMessage(message);
  const sig = secp.Signature.fromCompact(compact).addRecoveryBit(recId);
  const pubKeyPoint = sig.recoverPublicKey(msgHash);
  const uncompressed = pubKeyPoint.toRawBytes(false); // 65 bytes: 0x04 || x || y
  const addressHash = keccak_256(uncompressed.subarray(1));
  return "0x" + bytesToHex(addressHash.subarray(12)).toLowerCase();
}

export async function signLicenseKey(
  payload: LicensePayload,
  privateKeyBytes: Uint8Array,
): Promise<string> {
  const encoder = new TextEncoder();
  const payloadJson = JSON.stringify(payload);
  const payloadB64Url = base64UrlEncode(encoder.encode(payloadJson));
  const signingInput = encoder.encode(`PA1.${payloadB64Url}`);
  const sigBytes = await ed25519.signAsync(signingInput, privateKeyBytes);
  const sigB64Url = base64UrlEncode(sigBytes);
  return `PA1.${payloadB64Url}.${sigB64Url}`;
}

function buildCorsHeaders(env: Env): Record<string, string> {
  const origin = env.ALLOWED_ORIGIN?.trim() || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  env: Env,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...buildCorsHeaders(env),
    },
  });
}

async function rpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  fetchImpl: typeof fetch,
): Promise<T> {
  const res = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
  });

  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status} on ${method}`);
  }

  const data = (await res.json()) as JsonRpcResponse<T>;
  if (data.error) {
    throw new Error(`RPC error on ${method}: ${data.error.message || "unknown error"}`);
  }

  return data.result as T;
}

async function rpcCallWithFallback<T>(
  rpcUrls: string[],
  method: string,
  params: unknown[],
  fetchImpl: typeof fetch,
): Promise<T> {
  let lastError: Error | null = null;
  for (const url of rpcUrls) {
    try {
      return await rpcCall<T>(url, method, params, fetchImpl);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError || new Error(`All RPC endpoints failed on ${method}`);
}

function inspectUsdcTransferLogs(
  logs: RpcLog[] | undefined,
  officialUsdcLower: string,
  merchantWalletLower: string,
): { matched: boolean; sawRecipientTransfer: boolean; highestAmount: bigint } {
  let sawRecipientTransfer = false;
  let highestAmount = 0n;

  if (!Array.isArray(logs)) {
    return { matched: false, sawRecipientTransfer, highestAmount };
  }

  for (const log of logs) {
    if (!log || log.removed === true || typeof log.address !== "string") continue;
    if (log.address.toLowerCase() !== officialUsdcLower) continue;
    if (!Array.isArray(log.topics) || log.topics.length < 3) continue;
    if (typeof log.topics[0] !== "string" || log.topics[0].toLowerCase() !== TRANSFER_TOPIC) {
      continue;
    }

    const toTopic = log.topics[2];
    if (typeof toTopic !== "string" || !TOPIC_HEX_REGEX.test(toTopic)) continue;
    // Reject non-zero high padding bits to ensure valid ABI-encoded address topic.
    if (toTopic.slice(2, 26) !== "000000000000000000000000") continue;

    const decodedTo = "0x" + toTopic.slice(-40).toLowerCase();
    if (decodedTo !== merchantWalletLower) continue;

    if (
      typeof log.data !== "string" ||
      log.data.length !== 66 ||
      !HEX_DATA_REGEX.test(log.data)
    ) {
      continue;
    }

    let amount: bigint;
    try {
      amount = BigInt(log.data);
    } catch {
      continue;
    }

    sawRecipientTransfer = true;
    if (amount > highestAmount) {
      highestAmount = amount;
    }

    if (amount >= MIN_PAYMENT_AMOUNT) {
      return { matched: true, sawRecipientTransfer: true, highestAmount };
    }
  }

  return { matched: false, sawRecipientTransfer, highestAmount };
}

export async function handleClaimRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
  nowUnixSec: () => number = () => Math.floor(Date.now() / 1000),
): Promise<Response> {
  // Validate server configuration before processing payments.
  const merchantWalletRaw = env.MERCHANT_WALLET?.trim() || "";
  if (
    !ADDRESS_REGEX.test(merchantWalletRaw) ||
    merchantWalletRaw.toLowerCase() === ZERO_ADDRESS
  ) {
    return jsonResponse(
      { ok: false, error: "Server merchant wallet is not properly configured." },
      500,
      env,
    );
  }
  const merchantWalletLower = merchantWalletRaw.toLowerCase();

  let privateKeyBytes: Uint8Array;
  try {
    privateKeyBytes = parseEd25519PrivateKey(env.ED25519_PRIVATE_KEY || "");
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Server signing key is misconfigured.",
      },
      500,
      env,
    );
  }

  let body: ClaimRequestBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ ok: false, error: "Request body must be a JSON object." }, 400, env);
    }
    body = parsed as ClaimRequestBody;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON request body." }, 400, env);
  }

  // Step 1: Validate chainId in {8453, 42161, 137}.
  if (!isSupportedChainId(body.chainId)) {
    return jsonResponse(
      {
        ok: false,
        error: "Unsupported chainId. Supported networks: Base (8453), Arbitrum One (42161), Polygon PoS (137).",
      },
      400,
      env,
    );
  }
  const chainId: SupportedChainId = body.chainId;

  // Step 2: Validate txHash & signature formats and check KV for existing claim.
  if (typeof body.txHash !== "string" || !TX_HASH_REGEX.test(body.txHash)) {
    return jsonResponse(
      { ok: false, error: "Malformed txHash. Expected 0x followed by 64 hex characters." },
      400,
      env,
    );
  }
  if (typeof body.signature !== "string" || !SIGNATURE_REGEX.test(body.signature)) {
    return jsonResponse(
      { ok: false, error: "Malformed signature. Expected 0x followed by 130 hex characters." },
      400,
      env,
    );
  }

  const txHashLower = body.txHash.toLowerCase();
  const signature = body.signature;
  const kvKey = buildKvKey(chainId, txHashLower);
  const claimMessage = buildClaimMessage(chainId, txHashLower);

  let recoveredSigner: string;
  try {
    recoveredSigner = recoverPersonalSignAddress(claimMessage, signature);
  } catch {
    return jsonResponse(
      { ok: false, error: "Invalid personal_sign signature." },
      400,
      env,
    );
  }

  const existingRaw = await env.CLAIMED_TXS.get(kvKey);
  if (existingRaw !== null) {
    let existing: ClaimRecord;
    try {
      existing = JSON.parse(existingRaw) as ClaimRecord;
    } catch {
      return jsonResponse(
        { ok: false, error: "Corrupted claim record for transaction." },
        500,
        env,
      );
    }

    if (recoveredSigner.toLowerCase() === existing.wallet.toLowerCase()) {
      return jsonResponse(
        {
          ok: true,
          licenseKey: existing.licenseKey,
          reused: true,
          wallet: existing.wallet.toLowerCase(),
          chainId: existing.chainId ?? chainId,
          txHash: existing.txHash ?? txHashLower,
        },
        200,
        env,
      );
    }

    return jsonResponse(
      { ok: false, error: "Transaction already claimed by a different wallet." },
      409,
      env,
    );
  }

  // Step 3: Fetch receipt & latest block from chain RPC (with automatic fallback on 429/errors).
  const requiredConfirmations = MIN_CONFIRMATIONS[chainId];
  const rpcUrls = getRpcUrls(env, chainId);
  let receipt: RpcReceipt | null;
  let latestBlockHex: string | null;
  try {
    [receipt, latestBlockHex] = await Promise.all([
      rpcCallWithFallback<RpcReceipt | null>(rpcUrls, "eth_getTransactionReceipt", [txHashLower], fetchImpl),
      rpcCallWithFallback<string | null>(rpcUrls, "eth_blockNumber", [], fetchImpl),
    ]);
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to query chain RPC.",
      },
      502,
      env,
    );
  }

  if (!receipt || typeof receipt !== "object") {
    return jsonResponse(
      { ok: false, error: "Transaction receipt not found on the selected network." },
      400,
      env,
    );
  }

  if (receipt.status !== "0x1") {
    return jsonResponse(
      { ok: false, error: "Transaction reverted or did not succeed (status !== 0x1)." },
      400,
      env,
    );
  }

  if (
    typeof receipt.blockNumber !== "string" ||
    !HEX_DATA_REGEX.test(receipt.blockNumber) ||
    typeof latestBlockHex !== "string" ||
    !HEX_DATA_REGEX.test(latestBlockHex)
  ) {
    return jsonResponse(
      { ok: false, error: "Transaction is pending or block confirmation count is unavailable." },
      400,
      env,
    );
  }

  const txBlock = BigInt(receipt.blockNumber);
  const latestBlock = BigInt(latestBlockHex);
  const confirmations = latestBlock - txBlock + 1n;
  if (confirmations < requiredConfirmations) {
    return jsonResponse(
      {
        ok: false,
        error: `Insufficient confirmations (${confirmations < 0n ? 0 : confirmations.toString()}/${requiredConfirmations.toString()}) on chain ${chainId}. Please wait a few seconds and retry.`,
      },
      400,
      env,
    );
  }

  // Step 4: Inspect receipt.logs for official Circle native USDC Transfer >= 19 USDC to MERCHANT_WALLET.
  const officialUsdcLower = OFFICIAL_USDC[chainId].toLowerCase();
  const transferCheck = inspectUsdcTransferLogs(
    receipt.logs,
    officialUsdcLower,
    merchantWalletLower,
  );
  if (!transferCheck.matched) {
    if (transferCheck.sawRecipientTransfer) {
      return jsonResponse(
        {
          ok: false,
          error: `Insufficient USDC payment amount. Minimum required is 19.00 USDC (${MIN_PAYMENT_AMOUNT.toString()} units), found ${transferCheck.highestAmount.toString()} units.`,
        },
        400,
        env,
      );
    }
    return jsonResponse(
      {
        ok: false,
        error: "No official Circle native USDC Transfer to the merchant wallet was found in this transaction.",
      },
      400,
      env,
    );
  }

  // Step 5: Verify personal_sign signer matches receipt.from.
  if (typeof receipt.from !== "string" || !ADDRESS_REGEX.test(receipt.from)) {
    return jsonResponse(
      { ok: false, error: "Transaction receipt is missing a valid sender address." },
      400,
      env,
    );
  }
  const fromLower = receipt.from.toLowerCase();
  if (recoveredSigner.toLowerCase() !== fromLower) {
    return jsonResponse(
      {
        ok: false,
        error: "Signature does not match the wallet that sent the USDC payment transaction.",
      },
      403,
      env,
    );
  }

  // Step 6 & 7: Sign Ed25519 license key, persist claim to KV, and return response.
  const unixSec = nowUnixSec();
  const payload: LicensePayload = {
    v: 1,
    tier: "pro",
    chain: chainId,
    tx: txHashLower,
    wallet: fromLower,
    iat: unixSec,
  };

  const licenseKey = await signLicenseKey(payload, privateKeyBytes);
  const record: ClaimRecord = {
    wallet: fromLower,
    licenseKey,
    chainId,
    txHash: txHashLower,
    claimedAt: unixSec,
  };

  await env.CLAIMED_TXS.put(kvKey, JSON.stringify(record));

  return jsonResponse(
    {
      ok: true,
      licenseKey,
      reused: false,
      wallet: fromLower,
      chainId,
      txHash: txHashLower,
    },
    200,
    env,
  );
}

export function createWorker(fetchImpl: typeof fetch = fetch): ExportedHandler<Env> {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url = new URL(request.url);

      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: buildCorsHeaders(env),
        });
      }

      if (url.pathname === "/api/health" && request.method === "GET") {
        return jsonResponse(
          {
            ok: true,
            service: "perpaudit-license-worker",
            chains: [...SUPPORTED_CHAINS],
          },
          200,
          env,
        );
      }

      if (url.pathname === "/api/claim") {
        if (request.method !== "POST") {
          return jsonResponse({ ok: false, error: "Method not allowed. Use POST." }, 405, env);
        }
        return handleClaimRequest(request, env, fetchImpl);
      }

      return jsonResponse({ ok: false, error: "Not found." }, 404, env);
    },
  };
}

export default createWorker();
