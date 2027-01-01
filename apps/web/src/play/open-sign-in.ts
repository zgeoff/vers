import { match } from 'ts-pattern';
import type { SiteAccount } from './types';

interface SignInDoor {
  readonly readAccount: () => Promise<SiteAccount>;
  readonly reload: () => void;
  readonly openLogin: () => void;
}

// Takes the player to the login page. When another tab has signed the site in by now, that page has
// nothing to ask, and a fresh start of the game is what signs this device in. False when the site
// gives no answer, because the browser would then show its own error page in place of the game.
export async function openSignIn(door: SignInDoor): Promise<boolean> {
  const site = await door.readAccount();

  return match(site)
    .with({ kind: 'signed-in' }, () => {
      door.reload();

      return true;
    })
    .with({ kind: 'signed-out' }, () => {
      door.openLogin();

      return true;
    })
    .with({ kind: 'no-answer' }, () => false)
    .exhaustive();
}
