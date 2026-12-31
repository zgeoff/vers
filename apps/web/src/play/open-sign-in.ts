import type { SiteAccount } from './types';

interface SignInDoor {
  readonly readAccount: () => Promise<SiteAccount>;
  readonly reload: () => void;
  readonly openLogin: () => void;
}

// Takes the player to the login page. When another tab has signed the site in by now, that page has
// nothing to ask, and a fresh start of the game is what signs this device in.
export async function openSignIn(door: SignInDoor): Promise<void> {
  const site = await door.readAccount();

  if (site.kind === 'signed-in') {
    door.reload();
  } else {
    door.openLogin();
  }
}
