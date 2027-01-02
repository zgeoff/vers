// The service worker answers the page's own address with the page that it saved, and lets one that it
// never saved through to the site.
const NEWEST_PAGE = '/play?newest';

// the page that the site gives now, and null without one in time
export async function readNewestPage(
  send: (path: string, init: RequestInit) => Promise<Response>,
  limitMs: number,
): Promise<string | null> {
  try {
    const answer = await send(NEWEST_PAGE, {
      cache: 'no-store',
      signal: AbortSignal.timeout(limitMs),
    });

    return answer.ok ? await answer.text() : null;
  } catch {
    return null;
  }
}
