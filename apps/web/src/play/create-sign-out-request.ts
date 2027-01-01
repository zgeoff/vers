const KEY = 'vers-play-sign-out';

interface SignOutRequest {
  readonly write: (accountID: string) => void;

  // the account that the account page asked to log out, which one page of the game answers
  readonly take: () => string | null;
}

// How the account page asks the game to log out, in the tab that the player is in. Another site can
// open any address of the game, and can't write this.
export function createSignOutRequest(
  storage: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>,
): SignOutRequest {
  return {
    write: (accountID) => {
      storage.setItem(KEY, accountID);
    },
    take: () => {
      const accountID = storage.getItem(KEY);

      storage.removeItem(KEY);

      return accountID;
    },
  };
}
