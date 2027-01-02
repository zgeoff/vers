import type { PlayKind } from '@vers/game-client/game';

const KEYS: Readonly<Record<PlayKind, string>> = {
  account: 'vers-play-avatar',
  offline: 'vers-play-offline-avatar',
};

interface AvatarChoice {
  readonly read: () => string | null;
  readonly write: (avatarID: string | null) => void;
}

// The avatar of this kind that the player chose last in this browser, which the next page opens with.
export function createAvatarChoice(
  storage: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>,
  kind: PlayKind,
): AvatarChoice {
  const key = KEYS[kind];

  return {
    read: () => storage.getItem(key),
    write: (avatarID) => {
      if (avatarID === null) {
        storage.removeItem(key);
      } else {
        storage.setItem(key, avatarID);
      }
    },
  };
}
