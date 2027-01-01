import { createSignOutRequest } from './play/create-sign-out-request';

// Takes the player to the game's own log-out, which starts by itself for this account.
export function startGameSignOut(accountID: string): void {
  createSignOutRequest(sessionStorage).write(accountID);

  location.assign('/play/settings');
}
