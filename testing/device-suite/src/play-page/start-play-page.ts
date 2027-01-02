import invariant from 'tiny-invariant';
import type { PlayPage } from './types';

// each builds its page and starts its browser as it loads, so only one of them loads
const isDesktop = process.env['DEVICE_HOST'] === 'desktop';
const app = isDesktop ? await import('../app-window/start-app-page') : null;
const browser = isDesktop ? null : await import('./start-browser-page');

// The game on the real services, where the run asks for it: in a browser, or in the desktop app.
export function startPlayPage(): Promise<PlayPage> {
  const start = app?.startAppPage ?? browser?.startBrowserPage;

  invariant(start);

  return start();
}
