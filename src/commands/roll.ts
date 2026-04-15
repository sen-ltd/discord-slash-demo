import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type { CommandHandler } from './index.js';

const RollOptions = z.array(
  z.object({
    name: z.string(),
    value: z.union([z.string(), z.number(), z.boolean()]),
  }),
);

export interface RollDeps {
  // Injectable so tests can seed the RNG without mocking node:crypto.
  randomBelow: (n: number) => number;
}

export function createRollCommand(deps: RollDeps = defaultDeps): CommandHandler {
  return {
    name: 'roll',
    handle: (interaction) => {
      const parsed = RollOptions.safeParse(interaction.data?.options ?? []);
      if (!parsed.success) {
        return { type: 4, data: { content: 'roll: invalid options' } };
      }
      const sidesOpt = parsed.data.find((o) => o.name === 'sides');
      const sides =
        sidesOpt && typeof sidesOpt.value === 'number' ? sidesOpt.value : 6;
      if (!Number.isInteger(sides) || sides < 2 || sides > 1_000_000) {
        return {
          type: 4,
          data: { content: 'roll: `sides` must be an integer in 2..1000000' },
        };
      }
      const result = deps.randomBelow(sides) + 1;
      return {
        type: 4,
        data: { content: `You rolled a **${result}** (d${sides})` },
      };
    },
  };
}

const defaultDeps: RollDeps = {
  randomBelow: (n: number) => randomInt(0, n),
};

export const rollCommand = createRollCommand();
