import type { NewAvatar } from '@vers/game-client/game';
import type { Clock } from '@zgeoff/std';
import { z } from 'zod';

const KEY = 'vers-play-new-avatar';

// long enough to sign in on the way, and short enough that no old form makes an avatar
const LASTS_MS = 600_000;

const HandedSchema = z.object({
  name: z.string(),
  way: z.enum(['offline', 'self-found', 'trade']),
  untilMs: z.number(),
});

interface HandedAvatar {
  readonly write: (avatar: NewAvatar) => void;
  readonly take: () => NewAvatar | null;
}

// A filled form on its way to the page of the other kind of play, in the same tab.
export function createHandedAvatar(
  storage: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>,
  clock: Pick<Clock, 'now'>,
): HandedAvatar {
  return {
    write: (avatar) => {
      storage.setItem(
        KEY,
        JSON.stringify({
          name: avatar.name,
          way: avatar.way,
          untilMs: clock.now() + LASTS_MS,
        }),
      );
    },
    take: () => {
      const text = storage.getItem(KEY);

      storage.removeItem(KEY);

      if (text === null) {
        return null;
      }

      const handed = HandedSchema.parse(JSON.parse(text));

      return handed.untilMs > clock.now() ? { name: handed.name, way: handed.way } : null;
    },
  };
}
