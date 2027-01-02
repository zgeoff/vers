import type { SiteRoute } from './types';

// how long a button that leads to the site waits before it says that there is no connection
const LIMIT_MS = 8000;

// Whether the site answers at all, whatever it says.
export async function probeSite(route: SiteRoute): Promise<boolean> {
  try {
    await route.send(
      new Request(route.site, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(LIMIT_MS),
      }),
    );

    return true;
  } catch {
    return false;
  }
}
