#!/usr/bin/env node
import { generateKeyPairSync, sign, verify } from "node:crypto";

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

const { publicKey, privateKey } = generateKeyPairSync("ed25519");

// Extract raw 32-byte keys from ASN.1 DER wrappers:
// - SPKI Ed25519 DER is 44 bytes (12-byte header + 32-byte raw public key)
// - PKCS8 Ed25519 DER is 48 bytes (16-byte header + 32-byte raw private seed)
const spkiDer = publicKey.export({ format: "der", type: "spki" });
const pkcs8Der = privateKey.export({ format: "der", type: "pkcs8" });

if (spkiDer.length !== 44 || pkcs8Der.length !== 48) {
  throw new Error(
    `Unexpected Ed25519 DER lengths: spki=${spkiDer.length}, pkcs8=${pkcs8Der.length}`,
  );
}

const rawPub = spkiDer.subarray(spkiDer.length - 32);
const rawPriv = pkcs8Der.subarray(pkcs8Der.length - 32);

// Sanity self-test
const probe = Buffer.from("PA1.perpaudit-keygen-check");
const sig = sign(null, probe, privateKey);
if (!verify(null, probe, publicKey, sig)) {
  throw new Error("Ed25519 keypair self-test failed");
}

console.log("=== PerpAudit Ed25519 Keypair Generated ===");
console.log("");
console.log("PUBLIC KEY (safe to commit into extension/src/license/verifier.ts):");
console.log(`  base64url : ${toBase64Url(rawPub)}`);
console.log(`  hex       : ${rawPub.toString("hex")}`);
console.log("");
console.log("PRIVATE KEY (SECRET — NEVER commit to git, store ONLY in Cloudflare Worker secret):");
console.log(`  hex       : ${rawPriv.toString("hex")}`);
console.log(`  base64url : ${toBase64Url(rawPriv)}`);
console.log("");
console.log("Next steps:");
console.log("  1. Paste the PUBLIC KEY (base64url) into extension/src/license/verifier.ts");
console.log("     as PERPAUDIT_ED25519_PUBLIC_KEY_B64URL.");
console.log("  2. Store the PRIVATE KEY securely in Cloudflare Worker:");
console.log("       cd worker && npx wrangler secret put ED25519_PRIVATE_KEY");
console.log("     (Paste either the 64-char hex or base64url value above when prompted.)");
console.log("  3. Clear your terminal scrollback after saving the secret.");
