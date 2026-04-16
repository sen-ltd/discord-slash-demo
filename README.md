# discord-slash-demo

A minimal Hono reference for **Discord slash-command interaction webhooks**. Verifies incoming ed25519 signatures using only Node's built-in `crypto` module — no `tweetnacl`, no `@noble/ed25519`, no `discord.js`, no `@discordjs/rest`. Three runtime deps total.

The pitch: Discord delivers slash commands to your HTTPS endpoint as signed POST requests, and **you MUST verify the ed25519 signature over `timestamp + raw_body` or Discord rejects your endpoint as unhealthy**. Every tutorial either glosses over this or pulls in a heavy SDK. This repo is the ~250-line reference you'd actually read on day one.

The interesting bit lives in `src/verify.ts`: Discord gives you the application public key as a 64-char hex string (32 raw ed25519 bytes), but `node:crypto`'s `createPublicKey` does not accept raw points — it wants PEM, DER, JWK, or a pem-like object. So we hand-build a 12-byte DER SPKI prefix (`302a300506032b6570032100`), concat it with the 32 raw bytes, and hand the result to `createPublicKey({ format: 'der', type: 'spki' })`. That's the whole trick. Every Discord app public key fits this exact shape.

![Screenshot](https://sen.ltd/portfolio/discord-slash-demo/assets/screenshot.png)

## Commands

| Command | Options | Reply |
| --- | --- | --- |
| `/ping` | — | `Pong!` |
| `/echo` | `message: string` | echoes the text (truncated to 1900 chars) |
| `/roll` | `sides: int (2..1_000_000)`, default 6 | `You rolled a **N** (dM)` |

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | HTML page with setup instructions |
| `GET` | `/health` | `{status, version, commands}` |
| `POST` | `/interactions` | Discord-facing webhook (ed25519 verified) |

`POST /interactions` flow:

1. Read `X-Signature-Ed25519` and `X-Signature-Timestamp` headers → 401 if either is missing.
2. Read the **raw** request body via `c.req.raw.text()` (NOT `c.req.json()` — that consumes the bytes and you can't re-hash a parsed object).
3. Verify the signature with `node:crypto.verify(null, ...)`. → 401 if invalid.
4. `JSON.parse` the body. → 400 if malformed.
5. If `type === 1` (PING), reply `{type: 1}` (PONG — Discord sends this during endpoint registration).
6. If `type === 2` (APPLICATION_COMMAND), dispatch to the command registry and reply `{type: 4, data: {content: "..."}}`.

## Run locally

```bash
npm install
export DISCORD_PUBLIC_KEY=<64-char-hex-from-discord-developer-portal>
npm run dev        # tsx watch, port 8000
npm test           # vitest, 42 tests
npm run build      # tsc → dist/
npm start          # node dist/main.js
```

Set up your app on the [Discord Developer Portal](https://discord.com/developers/applications), copy the **Public Key** into `DISCORD_PUBLIC_KEY`, and point the **Interactions Endpoint URL** at `https://your-host/interactions`. Discord will send a PING to verify your endpoint before it accepts the URL — if verification fails, the portal shows "URL could not be verified" and refuses to save.

## Docker

```bash
docker build -t discord-slash-demo .
docker run --rm -p 8000:8000 -e DISCORD_PUBLIC_KEY=<hex> discord-slash-demo
```

Multi-stage `node:20-alpine`, non-root, ~146 MB runtime image.

## Register a command

Discord commands are registered via HTTP, not by the interactions endpoint. Use `curl`:

```bash
curl -X POST \
  -H "Authorization: Bot $DISCORD_BOT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "roll",
    "description": "Roll an N-sided die",
    "type": 1,
    "options": [
      { "name": "sides", "description": "Number of sides", "type": 4, "required": false }
    ]
  }' \
  "https://discord.com/api/v10/applications/$APP_ID/commands"
```

Option type `3` is STRING, `4` is INTEGER. See the Discord docs for the full list.

## The signature verification, in full

```ts
import { createPublicKey, verify, type KeyObject } from 'node:crypto';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export function hexPublicKeyToKeyObject(hex: string): KeyObject {
  const raw = Buffer.from(hex, 'hex');
  if (raw.length !== 32) throw new Error('public key must be 32 bytes');
  const der = Buffer.concat([ED25519_SPKI_PREFIX, raw]);
  return createPublicKey({ key: der, format: 'der', type: 'spki' });
}

export function verifySignature(
  publicKey: KeyObject,
  signatureHex: string,
  timestamp: string,
  rawBody: string,
): boolean {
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
```

That's the whole thing. No dependencies, no magic.

## Tests

42 vitest tests across four files:

- **`verify.test.ts`** — generates real ed25519 keypairs with `crypto.generateKeyPairSync('ed25519')`, signs messages, verifies them. Covers SPKI wrapping, hex parsing, wrong key, tampered body, tampered timestamp, short/non-hex signatures.
- **`commands.test.ts`** — `/ping`, `/echo` (happy + missing + non-string + truncation), `/roll` (happy + default d6 + invalid sides + non-integer), registry dispatch and unknown-command paths.
- **`http.test.ts`** — end-to-end: signs real interactions with a test-generated keypair, POSTs to the app via `app.request()`, asserts PONG, each command happy path, 401 on missing/tampered/foreign-key signatures, 400 on malformed JSON / missing type / unknown type. Also `/health` and `/`.
- **`main.test.ts`** — logger middleware smoke tests.

## What this is NOT

- **Not a command registration helper.** Use `curl` (shown above) or a one-off script. The registration API is a different endpoint from the interactions webhook.
- **Not a bot framework.** No gateway connection, no presence updates, no voice.
- **Not a component handler.** Buttons, select menus, and modals deliver `type: 3` and `type: 5` interactions — this repo only dispatches `type: 2` (APPLICATION_COMMAND).
- **Not a followup-message sender.** Use `PATCH /webhooks/$APP_ID/$INTERACTION_TOKEN/messages/@original` for that; it's an outbound HTTP call, unrelated to the webhook.
- **Not `discord.js`.** If you need presence, voice, or a command framework, use `discord.js`. This exists for the minority case where you want a signed-webhook reference you can read in ten minutes.

## License

MIT

<!-- sen-publish:links -->
## Links

- 📝 記事: https://sen.ltd/portfolio/articles/discord-slash-demo/
- 📝 dev.to: https://dev.to/sendotltd/discord-slash-commands-without-an-sdk-ed25519-in-250-lines-of-typescript-208l
<!-- /sen-publish:links -->
