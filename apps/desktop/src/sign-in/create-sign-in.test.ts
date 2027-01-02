import { expect, onTestFinished, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { swapAppCodeInputSchema } from '@vers/accounts-contract';
import type { AppSession } from '@vers/accounts-contract';
import { createBackgroundWork, toSettledResult } from '@zgeoff/std';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import type { z } from 'zod';
import { createSignIn } from './create-sign-in';

// the app's side of a sign-in, with a listener that a browser on this computer can reach
function setupTest() {
  const clock = createFakeClock();
  const background = createBackgroundWork({ onError: console.error });
  const opened: Array<string> = [];
  const swaps: Array<z.infer<typeof swapAppCodeInputSchema>> = [];
  const sessions: Array<AppSession> = [];
  const session = { accountID: 'ada', sessionID: 'one', refreshToken: 'token', expiresAtMs: 5 };

  const site: { answer: () => Promise<Response> } = {
    answer: () => Promise.resolve(Response.json({ kind: 'session', session })),
  };

  const signIn = createSignIn({
    site: 'https://vers.test',
    clock,
    random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
    send: async (request) => {
      const body: unknown = await request.json();

      // the site refuses anything else
      swaps.push(swapAppCodeInputSchema.parse(body));

      return site.answer();
    },
    listen: (answer) => {
      const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: answer });

      return {
        port: Number(server.url.port),
        stop: () => {
          background.run('stop the listener', () => server.stop(true));
        },
      };
    },
    openPage: (address) => {
      opened.push(address);
    },
    onSession: (kept) => {
      sessions.push(kept);

      return Promise.resolve();
    },
  });

  onTestFinished(signIn.stop);

  // what the site's page was asked last, and the address that it sends the browser back to
  const readLink = () => {
    const link = new URL(opened.at(-1) ?? '');

    const redirectAddress = link.searchParams.get('redirectAddress');
    const state = link.searchParams.get('state');
    const challenge = link.searchParams.get('challenge');

    invariant(redirectAddress !== null && state !== null && challenge !== null);

    return { link, redirectAddress, state, challenge };
  };

  return {
    clock,
    swaps,
    session,
    sessions,
    site,

    // a code is 32 bytes as base64url
    code: Buffer.alloc(32).toString('base64url'),
    signIn,
    readLink,
    comeBack: (code: string, state = readLink().state, init: RequestInit = {}) => {
      const query = new URLSearchParams({ code, state });

      return fetch(`${readLink().redirectAddress}?${query.toString()}`, init);
    },
  };
}

test('it opens the page of the site, and keeps the session of the player who comes back', async () => {
  const ctx = setupTest();

  ctx.signIn.start();

  const asked = ctx.readLink();

  const reply = await ctx.comeBack(ctx.code);
  const page = await reply.text();

  expect({ path: asked.link.origin + asked.link.pathname, sessions: ctx.sessions }).toStrictEqual({
    path: 'https://vers.test/app-sign-in',
    sessions: [ctx.session],
  });

  expect(asked.redirectAddress).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/signed-in$/u);
  expect(page).toContain('You’re signed in');
});

test('it swaps the code with the secret that its challenge came from', async () => {
  const ctx = setupTest();

  ctx.signIn.start();

  const asked = ctx.readLink();

  await ctx.comeBack(ctx.code);

  const verifier = ctx.swaps[0]?.verifier ?? '';
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  expect(ctx.swaps).toStrictEqual([
    { code: ctx.code, redirectAddress: asked.redirectAddress, verifier },
  ]);

  expect(asked.challenge).toBe(challenge);
});

test('it uses a code once when the browser asks for the page again', async () => {
  const ctx = setupTest();

  ctx.signIn.start();

  await ctx.comeBack(ctx.code);

  const again = await ctx.comeBack(ctx.code);
  const page = await again.text();

  expect(ctx.swaps).toBeArrayOfSize(1);
  expect(page).toContain('You’re signed in');
});

test('it takes no code that came with another state', async () => {
  const ctx = setupTest();

  ctx.signIn.start();

  const reply = await ctx.comeBack(ctx.code, 'guessed');

  expect([reply.status, ctx.swaps]).toStrictEqual([400, []]);
});

test('it hides from a page that reaches the port under another name', async () => {
  const ctx = setupTest();

  ctx.signIn.start();

  const reply = await ctx.comeBack(ctx.code, ctx.readLink().state, {
    headers: { host: 'evil.test' },
  });

  expect([reply.status, ctx.swaps]).toStrictEqual([404, []]);
});

test('it says that the sign-in did not work when the site refuses the code', async () => {
  const ctx = setupTest();

  ctx.site.answer = () => Promise.resolve(Response.json({ kind: 'refused' }));

  ctx.signIn.start();

  const reply = await ctx.comeBack(ctx.code);
  const page = await reply.text();

  expect(ctx.sessions).toStrictEqual([]);
  expect(page).toContain('The sign-in didn’t work');
});

test('it ends the attempt before it with a new press', async () => {
  const ctx = setupTest();

  ctx.signIn.start();

  const first = ctx.readLink().redirectAddress;

  ctx.signIn.start();

  await expect(fetch(first)).rejects.toThrow();

  const reply = await ctx.comeBack(ctx.code);

  expect(reply.status).toBe(200);
});

test('it drops a session that comes after a new press', async () => {
  const ctx = setupTest();

  ctx.site.answer = () => {
    ctx.signIn.start();

    return Promise.resolve(Response.json({ kind: 'session', session: ctx.session }));
  };

  ctx.signIn.start();

  // the new press closes the address that the browser came back to
  await toSettledResult(ctx.comeBack(ctx.code));

  expect([ctx.swaps.length, ctx.sessions]).toStrictEqual([1, []]);
});

test('it listens for half an hour', async () => {
  const ctx = setupTest();

  ctx.signIn.start();
  ctx.clock.advance(30 * 60_000);

  await expect(ctx.comeBack(ctx.code)).rejects.toThrow();
});
