import { expect, test } from 'bun:test';
import { signPlayerToken, signServiceToken, verifyCaller } from '@vers/caller';
import { createKeys } from '@vers/test-signer/create-keys';
import { importPKCS8 } from 'jose';
import { createClock } from '../create-clock';
import { observePeers } from './observe-peers';

async function setupTest() {
  const keys = await createKeys();

  const clock = createClock(100_000);
  const peers = observePeers({}, clock.now);
  const services = { game: [], features: [keys.publicKey], operator: [], release: [], web: [] };
  const publicKeys = { players: [keys.publicKey], yeses: [], services };

  const receive = peers.receive('game', async (request) => {
    const caller = await verifyCaller(request, { publicKeys, to: 'game', nowMs: clock.now() });

    return Response.json(caller, { status: caller.kind === 'refused' ? 401 : 200 });
  });

  return { keys, clock, receive };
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

  expect(reply.status).toBe(503);
});

test('it gives no reply to a call that the clock jumps past just before the service checks it', async () => {
  const ctx = await setupTest();

  const peers = observePeers({}, ctx.clock.now);

  const receive = peers.receive('game', () => {
    ctx.clock.jump(60_000);

    return Promise.resolve(new Response(null, { status: 401 }));
  });

  const token = await signServiceToken({
    from: 'features',
    to: 'game',
    privateKey: ctx.keys.privateKey,
    nowMs: ctx.clock.now(),
  });

  const reply = await receive(
    new Request('http://localhost/services/readReports', {
      headers: { authorization: `Bearer ${token}` },
    }),
  );

  expect(reply.status).toBe(503);
});

test('it passes on the refusal of a service that signed for another one', async () => {
  const ctx = await setupTest();

  const token = await signServiceToken({
    from: 'features',
    to: 'keys',
    privateKey: ctx.keys.privateKey,
    nowMs: ctx.clock.now(),
  });

  const reply = await ctx.receive(
    new Request('http://localhost/services/readReports', {
      headers: { authorization: `Bearer ${token}` },
    }),
  );

  expect(reply.status).toBe(401);
});

test('it passes on the refusal of a player whose token has run out', async () => {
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

  expect(reply.status).toBe(401);
});

test('it passes on the refusal of a call with no token', async () => {
  const ctx = await setupTest();

  const reply = await ctx.receive(
    new Request('http://localhost/services/readReports', { method: 'POST' }),
  );

  expect(reply.status).toBe(401);
});
