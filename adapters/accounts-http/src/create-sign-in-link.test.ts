import { expect, onTestFinished, test } from 'bun:test';
import { createORPCClient, isDefinedError, safe } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { verifyCaller } from '@vers/caller';
import type { ActingPlayer } from '@vers/caller';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import invariant from 'tiny-invariant';
import { createSignInLink } from './create-sign-in-link';

interface Context {
  readonly player: ActingPlayer | null;
}

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);
  const publicKey = await exportSPKI(keys.publicKey);

  const requests: Array<Request> = [];
  const timeouts: Array<number> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: () => replies.shift() ?? new Response(null, { status: 500 }),
  });

  onTestFinished(() => server.stop(true));

  const link = createSignInLink<Context>(
    {
      from: 'web',
      origin: server.url.origin,
      privateKey,
      clock: { now: () => 100_000 },
      send: (request, timeoutMs) => {
        requests.push(request.clone());
        timeouts.push(timeoutMs);

        return fetch(request);
      },
      readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
    },
    (context) => context.player,
  );

  const client: RouterContractClient<AccountsContract, Context> = createORPCClient(link);

  return { client, publicKey, replies, requests, server, timeouts };
}

test.each([
  { player: { accountID: 'ada', sessionID: 'first' } },
  { player: { accountID: 'ada', sessionID: null } },
])('it signs a call for $player', async (row) => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'deleted' } }));

  await safe(ctx.client.session.deleteSession({ id: 'first' }, { context: row }));

  const [request] = ctx.requests;

  invariant(request);

  const caller = await verifyCaller(request, {
    to: 'accounts',
    nowMs: 100_000,
    publicKeys: {
      players: [],
      yeses: [],
      services: { features: [], game: [], operator: [], release: [], web: [ctx.publicKey] },
    },
  });

  expect(caller).toStrictEqual({ kind: 'service', from: 'web', player: row.player });
});

test('it sends the call once, under the current trace, and waits 5 seconds', async () => {
  const ctx = await setupTest();

  await safe(ctx.client.session.deleteSession({ id: 'first' }, { context: { player: null } }));

  const [request] = ctx.requests;

  expect(ctx.timeouts).toStrictEqual([5000]);
  expect(request?.headers.get('traceparent')).toStartWith(`00-${'ab'.repeat(16)}-`);
  expect(request?.url).toBe(new URL('/services/session/deleteSession', ctx.server.url).href);
});

test('it keeps a typed refusal of the contract', async () => {
  const ctx = await setupTest();

  ctx.replies.push(
    Response.json(
      {
        json: {
          defined: true,
          code: 'UNAUTHORIZED',
          message: 'Unauthorized',
          data: { reason: 'missing-session' },
        },
      },
      { status: 401 },
    ),
  );

  const [error] = await safe(ctx.client.user.getCurrentUser({}, { context: { player: null } }));

  expect(isDefinedError(error)).toBeTrue();
  expect(error).toMatchObject({ code: 'UNAUTHORIZED', data: { reason: 'missing-session' } });
});

test('it reports a service that sends no reply as unavailable', async () => {
  const ctx = await setupTest();

  await ctx.server.stop(true);

  const call = ctx.client.user.getCurrentUser({}, { context: { player: null } });

  await expect(call).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });

  expect(ctx.requests).toHaveLength(1);
});
