import { spyOn } from 'bun:test';
import { z } from 'zod';

const playSchema = z.looseObject({ openStage: z.object({}) });
const avatarSchema = z.looseObject({ play: playSchema });
const valueSchema = z.looseObject({ avatar: avatarSchema });

const rowSchema = z.looseObject({
  table: z.literal('avatar'),
  id: z.tuple([z.string()]),
  value: valueSchema,
});

// The memory store copies each row as it puts it, so a throw here lands inside the save.
export function rejectStartSave(avatarID: string, onAttempt: () => void) {
  const clone = globalThis.structuredClone;
  let isRejected = false;

  return spyOn(globalThis, 'structuredClone').mockImplementation((value, options) => {
    const row = rowSchema.safeParse(value);

    if (row.success && row.data.id[0] === avatarID) {
      onAttempt();

      if (!isRejected) {
        isRejected = true;
        throw new Error('simulated memory save failure');
      }
    }

    return clone(value, options);
  });
}
