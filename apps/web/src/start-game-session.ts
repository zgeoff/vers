import { SAVE } from './play/constants';

// The game's own record of who is signed in on this device. Only a log-out reads it, so the site's
// pages load without the code behind it.
export async function startGameSession() {
  const browser = await import('@vers/device-browser');

  return browser.createBrowserSession(SAVE);
}
