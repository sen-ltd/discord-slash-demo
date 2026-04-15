// ed25519 signature verification for Discord interaction webhooks —
// using only node:crypto (Node 20+), no tweetnacl, no @noble/ed25519.
//
// Discord signs every POST to your interactions endpoint with a per-app
// ed25519 keypair. You verify with the application's public key, which
// Discord serves as a 64-char hex string (a 32-byte raw ed25519 point).
//
// The awkward part: node:crypto's `verify(null, msg, key, sig)` wants a
// KeyObject, and `createPublicKey` does NOT accept a raw point — it wants
// PEM, DER, JWK, or a pem-like object. So we wrap the 32 raw bytes in a
// DER SubjectPublicKeyInfo (SPKI) structure by hand. For ed25519 the
// prefix is a fixed 12-byte header; nothing else to compute.
//
// 0x30 0x2a           SEQUENCE, length 42
//   0x30 0x05         SEQUENCE, length 5       — AlgorithmIdentifier
//     0x06 0x03 0x2b 0x65 0x70  OID 1.3.101.112 (id-Ed25519)
//   0x03 0x21         BIT STRING, length 33
//     0x00            unused-bits byte
//     <32 bytes>      raw public key
//
// That's it. Every Discord app public key fits this exact shape.

import { createPublicKey, verify, type KeyObject } from 'node:crypto';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export class VerifyError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'bad_public_key_hex'
      | 'bad_public_key_length'
      | 'bad_signature_hex'
      | 'bad_signature_length'
      | 'verify_failed',
  ) {
    super(message);
    this.name = 'VerifyError';
  }
}

/**
 * Parse a 64-char hex Discord application public key into a Node KeyObject
 * that can be passed to `verify()`. Throws VerifyError on malformed input.
 */
export function hexPublicKeyToKeyObject(hex: string): KeyObject {
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    throw new VerifyError('public key is not hex', 'bad_public_key_hex');
  }
  const raw = Buffer.from(hex, 'hex');
  if (raw.length !== 32) {
    throw new VerifyError(
      `public key must be 32 bytes, got ${raw.length}`,
      'bad_public_key_length',
    );
  }
  const der = Buffer.concat([ED25519_SPKI_PREFIX, raw]);
  return createPublicKey({ key: der, format: 'der', type: 'spki' });
}

/**
 * Verify a Discord interaction signature.
 *
 * Discord signs the bytes `timestamp || raw_body`, so the two MUST be
 * concatenated before hashing. The raw body is critical — you cannot
 * stringify `JSON.parse(body)` and re-hash, because key ordering and
 * whitespace will differ and the signature will not match.
 *
 * @param publicKey  KeyObject from hexPublicKeyToKeyObject
 * @param signatureHex  X-Signature-Ed25519 header (128 hex chars)
 * @param timestamp  X-Signature-Timestamp header (opaque string)
 * @param rawBody    Raw request body as UTF-8 string
 * @returns true if the signature is valid, false otherwise
 */
export function verifySignature(
  publicKey: KeyObject,
  signatureHex: string,
  timestamp: string,
  rawBody: string,
): boolean {
  if (!/^[0-9a-fA-F]+$/.test(signatureHex)) return false;
  const sig = Buffer.from(signatureHex, 'hex');
  if (sig.length !== 64) return false;

  const message = Buffer.concat([
    Buffer.from(timestamp, 'utf8'),
    Buffer.from(rawBody, 'utf8'),
  ]);

  try {
    return verify(null, message, publicKey, sig);
  } catch {
    return false;
  }
}
