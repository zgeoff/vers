const LIMIT_MS = 15_000;

// Ends the site's session of this account. False when that didn't happen, so the player can try
// again.
export async function sendSignOut(
  send: (path: string, init: RequestInit) => Promise<Response>,
  accountID: string,
): Promise<boolean> {
  try {
    const response = await send('/api/sign-out', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accountID }),
      signal: AbortSignal.timeout(LIMIT_MS),
    });

    return response.ok;
  } catch {
    return false;
  }
}
