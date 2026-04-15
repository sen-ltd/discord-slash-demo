import { describe, it, expect, beforeAll } from 'vitest';
import {
  generateKeyPairSync,
  sign,
  type KeyObject,
} from 'node:crypto';
import { createApp } from '../src/app.js';
import { hexPublicKeyToKeyObject } from '../src/verify.js';
import {
  CommandRegistry,
  pingCommand,
  echoCommand,
  createRollCommand,
} from '../src/commands/index.js';

function publicKeyToHex(pk: KeyObject): string {
  const jwk = pk.export({ format: 'jwk' }) as { x?: string };
  return Buffer.from(jwk.x!, 'base64url').toString('hex');
}

function signBody(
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

describe('POST /interactions', () => {
  let privateKey: KeyObject;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    const kp = generateKeyPairSync('ed25519');
    privateKey = kp.privateKey;
    const hex = publicKeyToHex(kp.publicKey);
    const publicKey = hexPublicKeyToKeyObject(hex);
    const commands = new CommandRegistry([
      pingCommand,
      echoCommand,
      createRollCommand({ randomBelow: () => 3 }),
    ]);
    app = createApp({ publicKey, commands });
  });

  async function post(
    body: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    return app.request('/interactions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body,
    });
  }

  it('responds to PING with PONG', async () => {
    const ts = '1700000001';
    const body = JSON.stringify({ type: 1 });
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { type: number };
    expect(json.type).toBe(1);
  });

  it('executes /ping command', async () => {
    const ts = '1700000002';
    const body = JSON.stringify({
      type: 2,
      data: { name: 'ping' },
    });
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { type: number; data: { content: string } };
    expect(json.type).toBe(4);
    expect(json.data.content).toBe('Pong!');
  });

  it('executes /echo command', async () => {
    const ts = '1700000003';
    const body = JSON.stringify({
      type: 2,
      data: {
        name: 'echo',
        options: [{ name: 'message', type: 3, value: 'hi there' }],
      },
    });
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { content: string } };
    expect(json.data.content).toBe('hi there');
  });

  it('executes /roll command', async () => {
    const ts = '1700000004';
    const body = JSON.stringify({
      type: 2,
      data: {
        name: 'roll',
        options: [{ name: 'sides', type: 4, value: 20 }],
      },
    });
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { content: string } };
    expect(json.data.content).toContain('**4**');
    expect(json.data.content).toContain('d20');
  });

  it('returns 401 when signature headers missing', async () => {
    const res = await post(JSON.stringify({ type: 1 }), {});
    expect(res.status).toBe(401);
  });

  it('returns 401 when only signature header present', async () => {
    const res = await post(JSON.stringify({ type: 1 }), {
      'x-signature-ed25519': 'a'.repeat(128),
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 when only timestamp header present', async () => {
    const res = await post(JSON.stringify({ type: 1 }), {
      'x-signature-timestamp': '1700000000',
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 on signature mismatch', async () => {
    const ts = '1700000010';
    const body = JSON.stringify({ type: 1 });
    const sig = signBody(privateKey, ts, body);
    // Tamper with the body after signing.
    const tamperedBody = JSON.stringify({ type: 2 });
    const res = await post(tamperedBody, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 when another keypair signs', async () => {
    const other = generateKeyPairSync('ed25519');
    const ts = '1700000020';
    const body = JSON.stringify({ type: 1 });
    const sig = signBody(other.privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(401);
  });

  it('returns 400 on malformed JSON after valid signature', async () => {
    const ts = '1700000030';
    const body = '{not json';
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 on missing type field', async () => {
    const ts = '1700000040';
    const body = JSON.stringify({ foo: 'bar' });
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 on unknown interaction type', async () => {
    const ts = '1700000050';
    const body = JSON.stringify({ type: 999 });
    const sig = signBody(privateKey, ts, body);
    const res = await post(body, {
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /health', () => {
  it('returns status, version, commands', async () => {
    const { publicKey } = generateKeyPairSync('ed25519');
    const hex = publicKeyToHex(publicKey);
    const app = createApp({
      publicKey: hexPublicKeyToKeyObject(hex),
      commands: new CommandRegistry([pingCommand, echoCommand]),
    });
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      status: string;
      version: string;
      commands: string[];
    };
    expect(json.status).toBe('ok');
    expect(json.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(json.commands).toEqual(['echo', 'ping']);
  });
});

describe('GET /', () => {
  it('returns HTML landing page with setup instructions', async () => {
    const { publicKey } = generateKeyPairSync('ed25519');
    const hex = publicKeyToHex(publicKey);
    const app = createApp({
      publicKey: hexPublicKeyToKeyObject(hex),
      commands: new CommandRegistry([pingCommand]),
    });
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('DISCORD_PUBLIC_KEY');
    expect(body).toContain('/interactions');
  });
});

describe('404', () => {
  it('returns JSON 404 for unknown paths', async () => {
    const { publicKey } = generateKeyPairSync('ed25519');
    const hex = publicKeyToHex(publicKey);
    const app = createApp({
      publicKey: hexPublicKeyToKeyObject(hex),
      commands: new CommandRegistry([]),
    });
    const res = await app.request('/nope');
    expect(res.status).toBe(404);
  });
});
