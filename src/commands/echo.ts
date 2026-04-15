import { z } from 'zod';
import type { CommandHandler } from './index.js';

// Discord delivers command args as: data.options = [{name, type, value}, ...]
// The option shape is loose, so we validate with zod and fail safely.
const EchoOptions = z.array(
  z.object({
    name: z.string(),
    value: z.union([z.string(), z.number(), z.boolean()]),
  }),
);

export const echoCommand: CommandHandler = {
  name: 'echo',
  handle: (interaction) => {
    const parsed = EchoOptions.safeParse(interaction.data?.options ?? []);
    if (!parsed.success) {
      return { type: 4, data: { content: 'echo: invalid options' } };
    }
    const message = parsed.data.find((o) => o.name === 'message');
    if (!message || typeof message.value !== 'string') {
      return {
        type: 4,
        data: { content: 'echo: missing required `message` string option' },
      };
    }
    // Truncate to Discord's 2000-char message cap, minus a safety buffer.
    const content = message.value.slice(0, 1900);
    return { type: 4, data: { content } };
  },
};
