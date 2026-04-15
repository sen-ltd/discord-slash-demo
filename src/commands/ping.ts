import type { CommandHandler } from './index.js';

// /ping — the trivial health check. Takes no options.
export const pingCommand: CommandHandler = {
  name: 'ping',
  handle: () => ({
    type: 4,
    data: { content: 'Pong!' },
  }),
};
