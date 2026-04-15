import { describe, it, expect } from 'vitest';
import {
  generateKeyPairSync,
  sign,
  createPublicKey,
  type KeyObject,
} from 'node:crypto';
import {
  hexPublicKeyToKeyObject,
  verifySignature,
  VerifyError,
} from '../src/verify.js';

// Extract the 32 raw bytes from a KeyObject's JWK representation.
// Discord gives you these as hex; we need to exercise the round-trip.
function publicKeyToHex(pk: KeyObject): string {
  const jwk = pk.export({ format: 'jwk' }) as { x?: string };
  if (!jwk.x) throw new Error('not an ed25519 key');
  // JWK `x` is base64url-encoded 32 bytes.
  return Buffer.from(jwk.x, 'base64url').toString('hex');
}

function signMessage(
  privateKey: KeyObject,
  timestamp: string,
  body: string,
): string {
  const msg = Buffer.concat([
    Buffer.from(timestamp, 'utf8'),
    Buffer.from(body, 'utf8'),
  ]);
  return sign(null, msg, privateKey).toString('hex');
}

describe('hexPublicKeyToKeyObject', () => {
  it('wraps a 32-byte hex key into a usable KeyObject', () => {
    const { publicKey } = generateKeyPairSync('ed25519');
    const hex = publicKeyToHex(publicKey);
    const wrapped = hexPublicKeyToKeyObject(hex);
    expect(wrapped.asymmetricKeyType).toBe('ed25519');
  });

  it('round-trips: wrapped key verifies against the original', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const hex = publicKeyToHex(publicKey);
    const wrapped = hexPublicKeyToKeyObject(hex);

    const timestamp = '1700000000';
    const body = '{"type":1}';
    const sig = signMessage(privateKey, timestamp, body);

    expect(verifySignature(wrapped, sig, timestamp, body)).toBe(true);
  });

  it('accepts uppercase hex', () => {
    const { publicKey } = generateKeyPairSync('ed25519');
    const hex = publicKeyToHex(publicKey).toUpperCase();
    expect(() => hexPublicKeyToKeyObject(hex)).not.toThrow();
  });

  it('throws on non-hex input', () => {
    expect(() => hexPublicKeyToKeyObject('zzzz')).toThrow(VerifyError);
    try {
      hexPublicKeyToKeyObject('zzzz');
    } catch (e) {
      expect((e as VerifyError).code).toBe('bad_public_key_hex');
    }
  });

  it('throws on wrong length', () => {
    try {
      hexPublicKeyToKeyObject('00');
    } catch (e) {
      expect((e as VerifyError).code).toBe('bad_public_key_length');
    }
  });

  it('builds the same KeyObject as createPublicKey on PEM', () => {
    // Sanity check the SPKI prefix itself. If we export both keys as
    // raw 32 bytes, they should be bit-identical.
    const { publicKey } = generateKeyPairSync('ed25519');
    const pem = publicKey.export({ format: 'pem', type: 'spki' }) as string;
    const fromPem = createPublicKey({ key: pem, format: 'pem' });
    const hex = publicKeyToHex(publicKey);
    const fromHex = hexPublicKeyToKeyObject(hex);
    const a = (fromPem.export({ format: 'jwk' }) as { x?: string }).x;
    const b = (fromHex.export({ format: 'jwk' }) as { x?: string }).x;
    expect(a).toBe(b);
  });
});

describe('verifySignature', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const hex = publicKeyToHex(publicKey);
  const wrapped = hexPublicKeyToKeyObject(hex);
  const timestamp = '1700000000';
  const body = '{"type":2,"data":{"name":"ping"}}';
  const sig = signMessage(privateKey, timestamp, body);

  it('accepts a valid signature', () => {
    expect(verifySignature(wrapped, sig, timestamp, body)).toBe(true);
  });

  it('rejects a signature with mutated body', () => {
    expect(
      verifySignature(wrapped, sig, timestamp, body + ' '),
    ).toBe(false);
  });

  it('rejects a signature with mutated timestamp', () => {
    expect(
      verifySignature(wrapped, sig, '1700000001', body),
    ).toBe(false);
  });

  it('rejects a signature made with a different key', () => {
    const other = generateKeyPairSync('ed25519');
    const badSig = signMessage(other.privateKey, timestamp, body);
    expect(verifySignature(wrapped, badSig, timestamp, body)).toBe(false);
  });

  it('rejects non-hex signature', () => {
    expect(verifySignature(wrapped, 'not-hex-!!', timestamp, body)).toBe(false);
  });

  it('rejects short signature', () => {
    expect(verifySignature(wrapped, 'deadbeef', timestamp, body)).toBe(false);
  });
});
