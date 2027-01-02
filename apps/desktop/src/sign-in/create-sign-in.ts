import { createHash, timingSafeEqual } from 'node:crypto';
import type { AppSession } from '@vers/accounts-contract';
import type { Clock } from '@zgeoff/std';
import { buildReturnPage } from './build-return-page';
import { swapCode } from './swap-code';

interface Listener {
  readonly port: number;
  readonly stop: () => void;
}

interface SignInParts {
  // the site's own address, such as https://versidle.com
  readonly site: string;
  readonly clock: Pick<Clock, 'now' | 'schedule' | 'sleep'>;
  readonly random: (byteCount: number) => Uint8Array;
  readonly send: (request: Request) => Promise<Response>;

  // takes calls from this computer alone, at 127.0.0.1 and a port that was free
  readonly listen: (answer: (request: Request) => Promise<Response>) => Listener;

  // opens a page in the system's browser
  readonly openPage: (address: string) => void;

  // keeps the session, and answers once the app plays with it
  readonly onSession: (session: AppSession) => Promise<void>;
}

interface SignIn {
  // opens the site's page, and takes the player who comes back from it
  readonly start: () => void;
  readonly stop: () => void;
}

const RETURN_PATH = '/signed-in';

// long enough to make an account and to read its email
const ATTEMPT_LIMIT_MS = 30 * 60_000;

// Signs the app in through the player's own browser, as RFC 8252 asks. A new press ends the attempt
// before it.
export function createSignIn(parts: SignInParts): SignIn {
  let stopLast: (() => void) | null = null;

  const start = () => {
    stopLast?.();
    const verifier = Buffer.from(parts.random(32)).toString('base64url');
    const state = Buffer.from(parts.random(32)).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    // the browser asks again when the player reloads the page
    let finishing: Promise<boolean> | null = null;

    const finish = async (code: string, redirectAddress: string) => {
      const session = await swapCode(parts, { code, redirectAddress, verifier });

      // the player has asked again since, perhaps for another account
      if (session === null || stopLast !== stop) {
        return false;
      }

      await parts.onSession(session);

      return true;
    };

    const answer = async (request: Request): Promise<Response> => {
      const address = `http://127.0.0.1:${listener.port}${RETURN_PATH}`;

      const url = new URL(request.url);

      // a page of another site can reach this port under a name of its own
      if (
        request.method !== 'GET' ||
        request.headers.get('host') !== new URL(address).host ||
        url.pathname !== RETURN_PATH
      ) {
        return new Response(null, { status: 404 });
      }

      const code = url.searchParams.get('code');

      if (code === null || !isSame(url.searchParams.get('state') ?? '', state)) {
        return new Response(null, { status: 400 });
      }

      finishing ??= finish(code, address);

      const hasSession = await finishing;

      return buildReturnPage(hasSession);
    };

    const listener = parts.listen(answer);
    const cancelLimit = parts.clock.schedule(listener.stop, ATTEMPT_LIMIT_MS);

    const stop = () => {
      cancelLimit();

      listener.stop();
    };

    stopLast = stop;

    const link = new URL('/app-sign-in', parts.site);

    link.search = new URLSearchParams({
      challenge,
      redirectAddress: `http://127.0.0.1:${listener.port}${RETURN_PATH}`,
      state,
    }).toString();

    parts.openPage(link.href);
  };

  return {
    start,
    stop: () => {
      stopLast?.();
    },
  };
}

function isSame(given: string, own: string) {
  const left = Buffer.from(given);
  const right = Buffer.from(own);

  return left.length === right.length && timingSafeEqual(left, right);
}
