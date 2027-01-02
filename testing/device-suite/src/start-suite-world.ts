import { join } from 'node:path';
import { tokenUses } from '@vers/caller';
import { createClock } from '@vers/core-simulator/clock';
import { readGameCall } from '@vers/core-simulator/read-game-call';
import { startServices } from '@vers/core-simulator/services';
import type { GameAnswer, GameClient } from '@vers/device';
import { movesSchema, nameSchema } from '@vers/ledger-contract';
import { createBackgroundWork } from '@zgeoff/std';
import { z } from 'zod';
import type { Control } from './types';

const POLL_MS = 8000;
const GIVE_UP_MS = 3000;

interface GameCallSeen {
  readonly name: string;
  readonly accountID: string;
}

type Interfere = (name: string, send: () => Promise<Response>) => Promise<Response>;

const yesSchema = z.strictObject({
  by: nameSchema,
  feature: nameSchema,
  key: nameSchema,
  moves: movesSchema,
});

// The real services on one clock that follows the real one and jumps when a test asks. A device
// reaches them over HTTP, and learns there what the test has set. The rest of the site is the suite's
// own page, or the one that a test gives.
export async function startSuiteWorld(
  scripts: string,
  serveSite: (request: Request) => Promise<Response> = (request) => serveSuite(scripts, request),
  hostname = '127.0.0.1',
  port = 0,
) {
  const clock = createClock(Date.now());
  const running: Array<{ stop: () => void | Promise<void> }> = [];

  const services = await startServices(clock, createRandomBytes, running, {});

  const sessions = new Map([['simulator', services.session]]);

  const faults: Array<string> = [];
  const events: Array<unknown> = [];
  const calls: Array<GameCallSeen> = [];
  let control: Control = { number: 0, offsetMs: 0, dieAt: null, isDiskFull: false };
  let isConnected = true;
  let interfere: Interfere = sendAsIs;
  let held = Promise.withResolvers<void>();
  let moving = Promise.resolve();

  // the devices that wait for the next change
  const waiting = new Set<() => void>();

  // the last change that each device has taken
  const seenBy = new Map<string, number>();

  let taken = Promise.withResolvers<void>();

  const follow = () => {
    const previous = moving;

    moving = (async () => {
      await previous;

      await clock.advance(Math.max(0, Date.now() + control.offsetMs - clock.now()));
    })();

    return moving;
  };

  // a service that fails says so to the call that a test waits for
  const background = createBackgroundWork({ onError: console.error });

  const timer = setInterval(() => {
    background.run('follow the clock', follow);
  }, 25);

  const readSession = (accountID: string) => {
    const known = sessions.get(accountID) ?? services.signer.startSession(accountID);

    sessions.set(accountID, known);

    return known;
  };

  // the account of each token, which only the services can read from the token itself
  const owners = new Map<string, string>();

  // the web service's route
  const answerToken = async (request: Request, url: URL) => {
    const accountID = readAccountID(request);
    const use = tokenUses.find((known) => known === url.searchParams.get('use'));

    if (use === undefined) {
      return new Response(null, { status: 400 });
    }

    if (accountID === '') {
      return Response.json({ kind: 'signed-out' });
    }

    const token = await services.signer.createToken(readSession(accountID), use);

    const lifeMs = use === 'play' ? 300_000 : 60_000;

    owners.set(token, accountID);

    return Response.json({ kind: 'token', token, accountID, expiresAtMs: clock.now() + lifeMs });
  };

  const sendToGame = async (request: Request, name: string) => {
    const token = request.headers.get('authorization')?.replace('Bearer ', '') ?? '';

    const body = await request.text();

    calls.push({ name, accountID: owners.get(token) ?? '' });

    return interfere(name, () =>
      services.send(
        new Request(`${services.GAME_URL}/players/${name}`, {
          method: request.method,
          headers: request.headers,
          body,
        }),
      ),
    );
  };

  const sendToFeatures = (request: Request, name: string) =>
    services.send(new Request(`${services.origin}/players/${name}`, request));

  // the web service's route
  const answerYes = async (request: Request) => {
    const accountID = readAccountID(request);

    if (accountID === '') {
      return Response.json({ kind: 'signed-out' });
    }

    const body: unknown = await request.json();
    const signed = await services.signer.signYes(readSession(accountID), yesSchema.parse(body));

    return Response.json(signed);
  };

  const readControl = async (device: string, seen: number, signal: AbortSignal) => {
    seenBy.set(device, seen);

    settleTaken();

    if (seen === control.number) {
      const changed = Promise.withResolvers<void>();

      waiting.add(changed.resolve);

      // a device that dies ends its ask
      signal.addEventListener('abort', () => {
        if (waiting.delete(changed.resolve)) {
          seenBy.delete(device);
        }
      });

      await Promise.race([changed.promise, Bun.sleep(POLL_MS)]);

      waiting.delete(changed.resolve);
    }

    return Response.json(control);
  };

  const settleTaken = () => {
    if ([...seenBy.values()].every((seen) => seen === control.number)) {
      taken.resolve();
    }
  };

  const server = Bun.serve({
    hostname,
    port,
    idleTimeout: 30,
    async fetch(request) {
      const url = new URL(request.url);

      if (url.pathname.startsWith('/api/') && !isConnected) {
        return new Response(null, { status: 503 });
      }

      if (url.pathname === '/api/accounts/readToken') {
        return answerToken(request, url);
      }

      if (url.pathname === '/api/accounts/signYes') {
        return answerYes(request);
      }

      if (url.pathname.startsWith('/api/features/')) {
        return sendToFeatures(request, url.pathname.slice('/api/features/'.length));
      }

      // the site ends its session, whose cookie the browser then lacks
      if (url.pathname === '/api/accounts/endAppSession') {
        return Response.json({});
      }

      if (url.pathname === '/api/sign-out') {
        return new Response(null, {
          status: 204,
          headers: { 'set-cookie': 'account=; Max-Age=0; Path=/' },
        });
      }

      if (url.pathname === '/api/product-events') {
        const event: unknown = await request.json();

        events.push(event);

        return new Response(null, { status: 204 });
      }

      if (url.pathname.startsWith('/api/game/')) {
        return sendToGame(request, url.pathname.slice('/api/game/'.length));
      }

      if (url.pathname === '/control') {
        return readControl(
          url.searchParams.get('device') ?? '',
          Number(url.searchParams.get('seen')),
          request.signal,
        );
      }

      if (url.pathname === '/held') {
        held.resolve();

        return new Response();
      }

      if (url.pathname === '/fault') {
        const fault = await request.text();

        faults.push(fault);

        return new Response();
      }

      return serveSite(request);
    },
  });

  // answers once each device that lives has taken the change
  const apply = async (change: Partial<Control>) => {
    control = { ...control, ...change, number: control.number + 1 };
    taken = Promise.withResolvers();

    settleTaken();

    for (const tell of waiting) {
      tell();
    }

    waiting.clear();

    await follow();

    await Promise.race([taken.promise, Bun.sleep(GIVE_UP_MS)]);

    // a device that died between two asks never takes it
    for (const [device, seen] of seenBy) {
      if (seen !== control.number) {
        seenBy.delete(device);
      }
    }
  };

  return {
    url: server.url,
    services,
    faults,
    events,
    calls,
    apply,
    now: () => Date.now() + control.offsetMs,
    skip: (durationMs: number) => apply({ offsetMs: control.offsetMs + durationMs }),
    setConnected: (value: boolean) => {
      isConnected = value;
    },

    // each call from here on goes through it, so a test can lose or delay an answer
    interfere: (change: Interfere) => {
      interfere = change;
    },
    waitForHeld: async () => {
      await held.promise;

      held = Promise.withResolvers();
    },
    readGame: <Value>(
      run: (game: GameClient) => Promise<GameAnswer<Value>>,
      accountID = 'simulator',
    ) =>
      readGameCall(
        {
          clock,
          origin: services.GAME_URL,
          send: services.send,
          createToken: (use) => services.signer.createToken(readSession(accountID), use),
        },
        run,
      ),
    endSessions: () => {
      sessions.clear();
    },
    stop: async () => {
      clearInterval(timer);

      await server.stop(true);

      await moving;

      for (const part of running.toReversed()) {
        await part.stop();
      }
    },
  };
}

const PAGE = '<!doctype html><title>suite</title><script type="module" src="/page.js"></script>';

const SCRIPT_POLICY =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; connect-src 'self'";

function serveSuite(scripts: string, request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;

  const response =
    path === '/'
      ? new Response(PAGE, {
          headers: {
            'content-type': 'text/html',
            'content-security-policy': "default-src 'self'; script-src 'self'",
          },
        })
      : new Response(Bun.file(join(scripts, path)), {
          headers: { 'content-type': 'text/javascript', 'content-security-policy': SCRIPT_POLICY },
        });

  return Promise.resolve(response);
}

function createRandomBytes(size: number) {
  return crypto.getRandomValues(new Uint8Array(size));
}

function sendAsIs(_name: string, send: () => Promise<Response>) {
  return send();
}

const APP_TOKEN = 'Bearer app-';

// a header, a plain cookie or the desktop app's token stands in for the player's session
function readAccountID(request: Request): string {
  const cookies = new Bun.CookieMap(request.headers.get('cookie') ?? '');

  const sent = request.headers.get('authorization') ?? '';
  const ofApp = sent.startsWith(APP_TOKEN) ? sent.slice(APP_TOKEN.length) : null;

  return request.headers.get('x-account') ?? ofApp ?? cookies.get('account') ?? '';
}
