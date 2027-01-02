import type { KnownAvatar, PlayKind } from '@vers/game-client/game';
import { z } from 'zod';

const KnownAvatarsSchema = z.array(
  z.object({
    avatarID: z.string(),
    name: z.string(),
    way: z.enum(['self-found', 'trade']),
    level: z.number().nullable(),
  }),
);

interface KnownAvatars {
  readonly read: (kind: PlayKind) => ReadonlyArray<KnownAvatar>;
  readonly write: (kind: PlayKind, avatars: ReadonlyArray<KnownAvatar>) => void;
}

// The avatars of each kind of play, as the last page that played them listed them. A page of the
// other kind shows them too, and can't open their save.
export function createKnownAvatars(storage: Pick<Storage, 'getItem' | 'setItem'>): KnownAvatars {
  return {
    read: (kind) => {
      const text = storage.getItem(buildKey(kind));

      return text === null ? [] : KnownAvatarsSchema.parse(JSON.parse(text));
    },
    write: (kind, avatars) => {
      const known = avatars.map((avatar) => ({
        avatarID: avatar.avatarID,
        name: avatar.name,
        way: avatar.way,
        level: avatar.level,
      }));

      storage.setItem(buildKey(kind), JSON.stringify(known));
    },
  };
}

function buildKey(kind: PlayKind) {
  return `vers-play-known-${kind}`;
}
