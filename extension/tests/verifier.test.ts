import { describe, expect, it } from 'vitest';
import { webcrypto } from 'node:crypto';
import {
  base64UrlDecode,
  base64UrlEncode,
  decodeLicensePayloadUnverified,
  verifyLicenseKey,
} from '../src/license/verifier';

async function generateEd25519Keypair() {
  const pair = (await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;

  const spki = new Uint8Array(await webcrypto.subtle.exportKey('spki', pair.publicKey));
  const rawPubKey = spki.slice(spki.length - 32);
  return {
    privateKey: pair.privateKey,
    rawPubKey,
    pubKeyB64Url: base64UrlEncode(rawPubKey),
  };
}

async function signLicense(
  privateKey: CryptoKey,
  payload: Record<string, unknown>,
): Promise<string> {
  const enc = new TextEncoder();
  const payloadB64Url = base64UrlEncode(enc.encode(JSON.stringify(payload)));
  const signedBytes = enc.encode(`PA1.${payloadB64Url}`);
  const sigBuf = await webcrypto.subtle.sign({ name: 'Ed25519' }, privateKey, signedBytes);
  const sigB64Url = base64UrlEncode(new Uint8Array(sigBuf));
  return `PA1.${payloadB64Url}.${sigB64Url}`;
}

const VALID_PAYLOAD = {
  v: 1,
  tier: 'pro',
  chain: 8453,
  tx: `0x${'a'.repeat(64)}`,
  wallet: `0x${'b'.repeat(40)}`,
  iat: 1766628000,
};

describe('Offline Ed25519 PA1 license verifier', () => {
  it('verifies a validly signed Base, Arbitrum, and Polygon license key', async () => {
    const { privateKey, pubKeyB64Url, rawPubKey } = await generateEd25519Keypair();

    for (const chain of [8453, 42161, 137]) {
      const token = await signLicense(privateKey, { ...VALID_PAYLOAD, chain });
      const resB64 = await verifyLicenseKey(token, pubKeyB64Url);
      expect(resB64.valid).toBe(true);
      expect(resB64.payload?.chain).toBe(chain);
      expect(resB64.payload?.tier).toBe('pro');

      const resRaw = await verifyLicenseKey(token, rawPubKey);
      expect(resRaw.valid).toBe(true);

      const decoded = decodeLicensePayloadUnverified(token);
      expect(decoded?.chain).toBe(chain);
    }
  });

  it('rejects a 1-byte tampered payload', async () => {
    const { privateKey, pubKeyB64Url } = await generateEd25519Keypair();
    const token = await signLicense(privateKey, VALID_PAYLOAD);
    const [prefix, payloadB64, sigB64] = token.split('.');

    const payloadBytes = base64UrlDecode(payloadB64);
    const decodedText = new TextDecoder().decode(payloadBytes).replace('8453', '137');
    const tamperedPayload = base64UrlEncode(new TextEncoder().encode(decodedText));
    const tamperedToken = `${prefix}.${tamperedPayload}.${sigB64}`;

    const res = await verifyLicenseKey(tamperedToken, pubKeyB64Url);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/signature/i);
  });

  it('rejects a 1-byte tampered signature', async () => {
    const { privateKey, pubKeyB64Url } = await generateEd25519Keypair();
    const token = await signLicense(privateKey, VALID_PAYLOAD);
    const [prefix, payloadB64, sigB64] = token.split('.');

    const sigBytes = base64UrlDecode(sigB64);
    sigBytes[0] ^= 0xff;
    const tamperedToken = `${prefix}.${payloadB64}.${base64UrlEncode(sigBytes)}`;

    const res = await verifyLicenseKey(tamperedToken, pubKeyB64Url);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/signature/i);
  });

  it('rejects a token verified against a wrong public key', async () => {
    const signer = await generateEd25519Keypair();
    const other = await generateEd25519Keypair();
    const token = await signLicense(signer.privateKey, VALID_PAYLOAD);

    const res = await verifyLicenseKey(token, other.pubKeyB64Url);
    expect(res.valid).toBe(false);
  });

  it('rejects invalid chain IDs, bad format, and malformed payloads', async () => {
    const { privateKey, pubKeyB64Url } = await generateEd25519Keypair();

    // Unsupported chain ID (Ethereum mainnet = 1)
    const badChain = await signLicense(privateKey, { ...VALID_PAYLOAD, chain: 1 });
    expect((await verifyLicenseKey(badChain, pubKeyB64Url)).valid).toBe(false);

    // Invalid tier
    const badTier = await signLicense(privateKey, { ...VALID_PAYLOAD, tier: 'free' });
    expect((await verifyLicenseKey(badTier, pubKeyB64Url)).valid).toBe(false);

    // Invalid iat
    const badIat = await signLicense(privateKey, { ...VALID_PAYLOAD, iat: 0 });
    expect((await verifyLicenseKey(badIat, pubKeyB64Url)).valid).toBe(false);

    // Bad prefix / truncated token
    expect((await verifyLicenseKey('BAD.abc.def', pubKeyB64Url)).valid).toBe(false);
    expect((await verifyLicenseKey('', pubKeyB64Url)).valid).toBe(false);
    expect(decodeLicensePayloadUnverified('not-a-license')).toBeNull();
  });
});
