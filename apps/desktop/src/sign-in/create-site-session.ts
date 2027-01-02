import type { SiteRoute } from '../app-calls/types';

interface SiteSessionParts extends SiteRoute {
  readonly token: {
    readonly read: () => Promise<string | null>;
    readonly write: (token: string | null) => Promise<void>;
  };
}

interface SiteSession {
  // a call as whoever is signed in
  readonly send: (request: Request) => Promise<Response>;

  // false when a session goes on, because the site gave no answer or the player signed in again
  readonly end: () => Promise<boolean>;
}

const CALL_LIMIT_MS = 10_000;

// The app's own session at the site. The token stays in the program, and goes to the site alone.
export function createSiteSession(parts: SiteSessionParts): SiteSession {
  const sendWith = (token: string | null, request: Request) => {
    const headers = new Headers(request.headers);

    if (token !== null) {
      headers.set('authorization', `Bearer ${token}`);
    }

    // a site that sends the call elsewhere would take the token with it
    return parts.send(new Request(request, { headers, redirect: 'error' }));
  };

  return {
    send: async (request) => {
      const token = await parts.token.read();

      return sendWith(token, request);
    },
    end: async () => {
      const token = await parts.token.read();

      if (token === null) {
        return true;
      }

      try {
        const reply = await sendWith(
          token,
          new Request(`${parts.site}/api/accounts/endAppSession`, {
            method: 'POST',
            signal: AbortSignal.timeout(CALL_LIMIT_MS),
          }),
        );

        if (!reply.ok) {
          return false;
        }
      } catch {
        return false;
      }

      const kept = await parts.token.read();

      // a sign-in that came meanwhile has a session of its own
      if (kept === token) {
        await parts.token.write(null);
      }

      return kept === token;
    },
  };
}
