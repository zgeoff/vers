const KEY = 'vers-play-avatar';

interface AvatarChoice {
  readonly read: () => string | null;
  readonly write: (avatarID: string | null) => void;
}

// The avatar that the player chose last in this browser, which the next page opens with.
export function createAvatarChoice(
  storage: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>,
): AvatarChoice {
  return {
    read: () => storage.getItem(KEY),
    write: (avatarID) => {
      if (avatarID === null) {
        storage.removeItem(KEY);
      } else {
        storage.setItem(KEY, avatarID);
      }
    },
  };
}
