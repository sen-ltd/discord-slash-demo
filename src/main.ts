import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { hexPublicKeyToKeyObject } from './verify.js';
import {
  CommandRegistry,
  pingCommand,
  echoCommand,
  rollCommand,
} from './commands/index.js';

const PORT = Number(process.env.PORT ?? 8000);
const HOST = process.env.HOST ?? '0.0.0.0';

const publicKeyHex = process.env.DISCORD_PUBLIC_KEY;
if (!publicKeyHex) {
  // eslint-disable-next-line no-console
  console.error(
    JSON.stringify({
      t: new Date().toISOString(),
      level: 'error',
      msg: 'DISCORD_PUBLIC_KEY env var is required (64-char hex from Discord Developer Portal)',
    }),
  );
  process.exit(1);
}

const publicKey = hexPublicKeyToKeyObject(publicKeyHex);
const commands = new CommandRegistry([pingCommand, echoCommand, rollCommand]);
const app = createApp({ publicKey, commands });

serve(
  {
    fetch: app.fetch,
    port: PORT,
    hostname: HOST,
  },
  (info) => {
    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({
        t: new Date().toISOString(),
        msg: 'listening',
        host: HOST,
        port: info.port,
        commands: commands.names(),
      }),
    );
  },
);

function shutdown(signal: string): void {
  // eslint-disable-next-line no-console
  console.log(
    JSON.stringify({ t: new Date().toISOString(), msg: 'shutdown', signal }),
  );
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
