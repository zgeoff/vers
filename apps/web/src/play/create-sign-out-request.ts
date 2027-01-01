const KEY = 'vers-play-sign-out';

interface SignOutRequest {
  readonly write: () => void;

  // whether the account page asked, which one page of the game answers
  readonly take: () => boolean;
}

// How the account page asks the game to log out, in the tab that the player is in. Another site can
// open any address of the game, and can't write this.
export function createSignOutRequest(
  storage: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>,
): SignOutRequest {
  return {
    write: () => {
      storage.setItem(KEY, 'asked');
    },
    take: () => {
      const isAsked = storage.getItem(KEY) !== null;

      storage.removeItem(KEY);

      return isAsked;
    },
  };
}
