import * as ed25519 from '@noble/ed25519';
import type { LicenseCheckResult, LicensePayload } from '../engine/types';

/**
 * PLACEHOLDER 32-byte raw Ed25519 public key (base64url encoded).
 * No private key is committed or stored anywhere in this repository.
 * Before publishing to the Chrome Web Store, replace this constant with the
 * public key printed by `node worker/scripts/generate-keys.mjs`.
 */
export const PERPAUDIT_ED25519_PUBLIC_KEY_B64URL =
  'EwLM2FPhsc7d2Q7iIkwYz1Hj0J8WyiIISrlHB2ktrus';

const VALID_CHAIN_IDS = new Set([8453, 42161, 137]);
const TX_HASH_RE = /^0x[0-9a-f]{64}$/i;
const WALLET_RE = /^0x[0-9a-f]{40}$/i;
const HEX_64_RE = /^(?:0x)?([0-9a-f]{64})$/i;

// ASN.1 DER SPKI prefix for a raw 32-byte Ed25519 public key (RFC 8410)
const ED25519_SPKI_PREFIX = new Uint8Array([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(input: string): Uint8Array {
  if (!input || !/^[A-Za-z0-9\-_]+={0,2}$/.test(input)) {
    throw new Error('Invalid base64url encoding.');
  }
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBufferCopy(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function parsePublicKeyBytes(input?: Uint8Array | string): Uint8Array {
  if (input === undefined) {
    return base64UrlDecode(PERPAUDIT_ED25519_PUBLIC_KEY_B64URL);
  }
  if (input instanceof Uint8Array) {
    if (input.length === 44) {
      return input.slice(12);
    }
    if (input.length !== 32) {
      throw new Error(`Invalid Ed25519 public key length: ${input.length} (expected 32 bytes).`);
    }
    return input;
  }
  const trimmed = input.trim();
  const hexMatch = trimmed.match(HEX_64_RE);
  if (hexMatch) {
    const hex = hexMatch[1];
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  const decoded = base64UrlDecode(trimmed);
  if (decoded.length === 44) {
    return decoded.slice(12);
  }
  if (decoded.length !== 32) {
    throw new Error(`Invalid Ed25519 public key length: ${decoded.length} (expected 32 bytes).`);
  }
  return decoded;
}

function isValidPayload(value: unknown): value is LicensePayload {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return (
    p.v === 1 &&
    p.tier === 'pro' &&
    typeof p.chain === 'number' &&
    Number.isInteger(p.chain) &&
    VALID_CHAIN_IDS.has(p.chain) &&
    typeof p.tx === 'string' &&
    TX_HASH_RE.test(p.tx) &&
    typeof p.wallet === 'string' &&
    WALLET_RE.test(p.wallet) &&
    typeof p.iat === 'number' &&
    Number.isFinite(p.iat) &&
    p.iat > 0
  );
}

/**
 * Decode a `PA1.<payloadB64Url>.<sigB64Url>` token's payload WITHOUT verifying its signature.
 * Useful for inspecting metadata before or alongside cryptographic verification.
 */
export function decodeLicensePayloadUnverified(key: string): LicensePayload | null {
  try {
    const trimmed = key.trim();
    const parts = trimmed.split('.');
    if (parts.length !== 3 || parts[0] !== 'PA1') return null;
    const jsonBytes = base64UrlDecode(parts[1]);
    const parsed: unknown = JSON.parse(textDecoder.decode(jsonBytes));
    return isValidPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function verifyEd25519Signature(
  messageBytes: Uint8Array,
  sigBytes: Uint8Array,
  pubKeyRaw32: Uint8Array,
): Promise<boolean> {
  // Prefer native Web Crypto API (zero-overhead in Chrome MV3 & Node 20+)
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const spki = new Uint8Array(ED25519_SPKI_PREFIX.length + 32);
      spki.set(ED25519_SPKI_PREFIX, 0);
      spki.set(pubKeyRaw32, ED25519_SPKI_PREFIX.length);

      const cryptoKey = await subtle.importKey(
        'spki',
        toArrayBufferCopy(spki),
        { name: 'Ed25519' },
        false,
        ['verify'],
      );
      return await subtle.verify(
        { name: 'Ed25519' },
        cryptoKey,
        toArrayBufferCopy(sigBytes),
        toArrayBufferCopy(messageBytes),
      );
    } catch {
      // Fall through to @noble/ed25519 when runtime lacks Web Crypto Ed25519
    }
  }

  return await ed25519.verifyAsync(sigBytes, messageBytes, pubKeyRaw32);
}

/**
 * Offline Ed25519 verification of a PerpAudit Pro license key.
 * Exact signed bytes: UTF-8 encoding of `"PA1." + payloadB64Url`.
 */
export async function verifyLicenseKey(
  key: string,
  publicKeyRawBytesOrB64?: Uint8Array | string,
): Promise<LicenseCheckResult> {
  if (typeof key !== 'string' || !key.trim()) {
    return { valid: false, error: 'License key is empty.' };
  }

  const trimmed = key.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'PA1') {
    return {
      valid: false,
      error: 'Invalid license format. Expected PA1.<payload>.<signature>.',
    };
  }

  const [, payloadB64Url, sigB64Url] = parts;
  if (!payloadB64Url || !sigB64Url) {
    return { valid: false, error: 'License token is missing payload or signature.' };
  }

  let payloadBytes: Uint8Array;
  let sigBytes: Uint8Array;
  try {
    payloadBytes = base64UrlDecode(payloadB64Url);
    sigBytes = base64UrlDecode(sigB64Url);
  } catch {
    return { valid: false, error: 'License key contains invalid base64url characters.' };
  }

  if (sigBytes.length !== 64) {
    return { valid: false, error: 'Invalid Ed25519 signature length.' };
  }

  let pubKeyBytes: Uint8Array;
  try {
    pubKeyBytes = parsePublicKeyBytes(publicKeyRawBytesOrB64);
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid Ed25519 public key.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(payloadBytes));
  } catch {
    return { valid: false, error: 'License payload is not valid JSON.' };
  }

  if (!isValidPayload(parsed)) {
    return {
      valid: false,
      error: 'License payload failed schema or supported-chain validation.',
    };
  }

  const signedBytes = textEncoder.encode(`PA1.${payloadB64Url}`);
  let sigValid = false;
  try {
    sigValid = await verifyEd25519Signature(signedBytes, sigBytes, pubKeyBytes);
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    return { valid: false, error: 'Ed25519 signature verification failed.' };
  }

  return {
    valid: true,
    payload: {
      v: 1,
      tier: 'pro',
      chain: parsed.chain,
      tx: parsed.tx.toLowerCase(),
      wallet: parsed.wallet.toLowerCase(),
      iat: parsed.iat,
    },
  };
}
