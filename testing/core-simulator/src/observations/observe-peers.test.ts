import { expect, test } from 'bun:test';
import { signPlayerToken, signServiceToken } from '@vers/caller';
import { createKeys } from '@vers/test-signer/create-keys';
import { importPKCS8 } from 'jose';
import { createClock } from '../create-clock';
import { observePeers } from './observe-peers';

async function setupTest() {
  const keys = await createKeys();

  const clock = createClock(100_000);
  const peers = observePeers({}, clock.now);
  const reached: Array<string> = [];

  const receive = peers.receive('game', (request) => {
    reached.push(new URL(request.url).pathname);

    return Promise.resolve(new Response(null, { status: 401 }));
  });

  return { keys, clock, reached, receive };
}

test('it gives no reply to a call that the clock jumped past while its service signed it', async () => {
  const ctx = await setupTest();

  const signing = signServiceToken({
    from: 'features',
    to: 'game',
    privateKey: ctx.keys.privateKey,
    nowMs: ctx.clock.now(),
  });

  ctx.clock.jump(60_000);

  const token = await signing;

  const reply = await ctx.receive(
    new Request('http://localhost/services/readReports', {
      headers: { authorization: `Bearer ${token}` },
    }),
  );

  expect({ status: reply.status, reached: ctx.reached }).toStrictEqual({
    status: 503,
    reached: [],
  });
});

test('it lets the service judge the old token of a player', async () => {
  const ctx = await setupTest();
  const privateKey = await importPKCS8(ctx.keys.privateKey, 'EdDSA');

  const token = await signPlayerToken(
    { accountID: 'ada', sessionID: 'session', use: 'play', nowMs: ctx.clock.now() },
    { id: 'current', privateKey },
  );

  ctx.clock.jump(300_000);

  const reply = await ctx.receive(
    new Request('http://localhost/players/listAvatars', {
      headers: { authorization: `Bearer ${token}` },
    }),
  );

  expect({ status: reply.status, reached: ctx.reached }).toStrictEqual({
    status: 401,
    reached: ['/players/listAvatars'],
  });
});
