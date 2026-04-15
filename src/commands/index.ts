// Discord interaction types. The integer codes are documented at
// https://discord.com/developers/docs/interactions/receiving-and-responding
// We don't pull the full interaction type tree — only what we dispatch on.
export const INTERACTION_TYPE_PING = 1;
export const INTERACTION_TYPE_APPLICATION_COMMAND = 2;

// Response type 4 = CHANNEL_MESSAGE_WITH_SOURCE (the "normal" reply shape).
export const RESPONSE_TYPE_PONG = 1;
export const RESPONSE_TYPE_CHANNEL_MESSAGE = 4;

export interface Interaction {
  type: number;
  data?: {
    name?: string;
    options?: unknown;
  };
}

export interface InteractionResponse {
  type: number;
  data?: {
    content?: string;
    flags?: number;
  };
}

export interface CommandHandler {
  name: string;
  handle: (interaction: Interaction) => InteractionResponse;
}

export class CommandRegistry {
  private readonly handlers = new Map<string, CommandHandler>();

  constructor(handlers: readonly CommandHandler[] = []) {
    for (const h of handlers) this.register(h);
  }

  register(handler: CommandHandler): void {
    this.handlers.set(handler.name, handler);
  }

  names(): string[] {
    return [...this.handlers.keys()].sort();
  }

  dispatch(interaction: Interaction): InteractionResponse {
    const name = interaction.data?.name;
    if (!name || typeof name !== 'string') {
      return {
        type: RESPONSE_TYPE_CHANNEL_MESSAGE,
        data: { content: 'Unknown command.' },
      };
    }
    const handler = this.handlers.get(name);
    if (!handler) {
      return {
        type: RESPONSE_TYPE_CHANNEL_MESSAGE,
        data: { content: `Unknown command: \`${name}\`` },
      };
    }
    return handler.handle(interaction);
  }
}

export { pingCommand } from './ping.js';
export { echoCommand } from './echo.js';
export { rollCommand, createRollCommand } from './roll.js';
