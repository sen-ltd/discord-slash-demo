import { Hono } from 'hono';
import type { KeyObject } from 'node:crypto';
import { requestLogger } from './middleware/logger.js';
import { verifySignature } from './verify.js';
import {
  CommandRegistry,
  INTERACTION_TYPE_APPLICATION_COMMAND,
  INTERACTION_TYPE_PING,
  RESPONSE_TYPE_PONG,
} from './commands/index.js';

export const APP_VERSION = '0.1.0';

export interface AppDeps {
  publicKey: KeyObject;
  commands: CommandRegistry;
}

// createApp — factory pattern so tests can inject their own KeyObject
// (generated from a real keypair they control) and a fresh registry.
// No globals.
export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.use('*', requestLogger());

  app.get('/health', (c) =>
    c.json({
      status: 'ok',
      version: APP_VERSION,
      commands: deps.commands.names(),
    }),
  );

  app.post('/interactions', async (c) => {
    const signature = c.req.header('x-signature-ed25519');
    const timestamp = c.req.header('x-signature-timestamp');

    // Discord always sets both; a request missing either is either a
    // probe or malicious. Reply 401 — Discord interprets 401 as "invalid
    // interaction target" and will retry a few times, then mark the
    // endpoint unhealthy. That's the contract.
    if (!signature || !timestamp) {
      return c.json({ error: 'missing_signature_headers' }, 401);
    }

    // You MUST read the raw bytes before anything else parses them.
    // Hono's `c.req.json()` consumes the body; once you've done that,
    // the bytes you'd need to re-hash are gone, and re-stringifying
    // the parsed value will not round-trip (key order, whitespace).
    const rawBody = await c.req.raw.text();

    if (!verifySignature(deps.publicKey, signature, timestamp, rawBody)) {
      return c.json({ error: 'invalid_signature' }, 401);
    }

    let interaction: { type?: number; data?: { name?: string; options?: unknown } };
    try {
      interaction = JSON.parse(rawBody);
    } catch {
      return c.json({ error: 'malformed_body' }, 400);
    }

    if (typeof interaction?.type !== 'number') {
      return c.json({ error: 'missing_type' }, 400);
    }

    // PING: Discord sends one to verify your endpoint is alive. Reply
    // with {type: 1}. This happens at endpoint-registration time and
    // periodically thereafter.
    if (interaction.type === INTERACTION_TYPE_PING) {
      return c.json({ type: RESPONSE_TYPE_PONG });
    }

    if (interaction.type === INTERACTION_TYPE_APPLICATION_COMMAND) {
      const response = deps.commands.dispatch({
        type: interaction.type,
        data: interaction.data,
      });
      return c.json(response);
    }

    return c.json({ error: 'unsupported_interaction_type' }, 400);
  });

  app.get('/', (c) => c.html(landingPage(deps.commands.names())));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  return app;
}

function landingPage(commandNames: readonly string[]): string {
  const cmdList = commandNames.map((n) => `<li><code>/${n}</code></li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>discord-slash-demo v${APP_VERSION}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body { font: 14px/1.5 -apple-system, system-ui, sans-serif; max-width: 760px; margin: 2rem auto; padding: 0 1rem; color: #1f2328; background: #f6f8fa; }
  h1 { font-size: 1.4rem; margin-bottom: 0.2rem; }
  .muted { color: #656d76; }
  h2 { font-size: 1rem; margin-top: 1.8rem; border-bottom: 1px solid #d0d7de; padding-bottom: 0.3rem; }
  code { background: #eaeef2; padding: 1px 4px; border-radius: 3px; font-size: 0.9em; }
  pre { background: #0d1117; color: #e6edf3; padding: 0.8rem 1rem; border-radius: 6px; overflow-x: auto; font-size: 12px; }
</style>
</head>
<body>
<h1>discord-slash-demo <span class="muted">v${APP_VERSION}</span></h1>
<p class="muted">A minimal Hono reference for Discord slash-command interaction webhooks. ed25519 signature verification using only <code>node:crypto</code>.</p>

<h2>Setup</h2>
<p>Set <code>DISCORD_PUBLIC_KEY</code> to your application's public key (64-char hex) from the Discord Developer Portal:</p>
<pre>export DISCORD_PUBLIC_KEY=0123456789abcdef...  # 64 hex chars, 32 bytes
npm start</pre>
<p>Then point your app's <em>Interactions Endpoint URL</em> at <code>https://your-host/interactions</code>. Discord will send a PING during registration.</p>

<h2>Endpoints</h2>
<ul>
  <li><code>GET  /</code> — this page</li>
  <li><code>GET  /health</code> — <code>{status, version, commands}</code></li>
  <li><code>POST /interactions</code> — Discord-facing webhook (signed)</li>
</ul>

<h2>Registered commands</h2>
<ul>${cmdList}</ul>

<h2>Register with Discord</h2>
<pre>curl -X POST \\
  -H "Authorization: Bot $DISCORD_BOT_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"ping","description":"Health check","type":1}' \\
  https://discord.com/api/v10/applications/$APP_ID/commands</pre>

<p class="muted">No SDKs. No <code>tweetnacl</code>. Three runtime deps (hono, @hono/node-server, zod).</p>
</body>
</html>`;
}
