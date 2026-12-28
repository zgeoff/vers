import { expect, test } from 'bun:test';
import { exportSPKI, generateKeyPair } from 'jose';
import { signPlayerToken } from './sign-player-token';
import { signServiceToken } from './sign-service-token';
import { verifyCaller } from './verify-caller';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519');

  const game = [await exportSPKI(keys.publicKey)];

  const publicKeys = {
    players: [],
    yeses: [],
    services: { game, accounts: [], features: [], operator: [], release: [], publisher: [] },
  };

  const token = await signServiceToken({
    from: 'game',
    to: 'keys',
    nowMs: 100_000,
    privateKey: keys.privateKey,
  });

  return {
    request: new Request('http://localhost', { headers: { authorization: `Bearer ${token}` } }),
    publicKeys,
    keys,
  };
}

test.each([
  { to: 'keys', nowMs: 100_000, answer: { kind: 'service', from: 'game' } },
  { to: 'keys', nowMs: 160_000, answer: { kind: 'refused' } },
  { to: 'keys', nowMs: 99_000, answer: { kind: 'refused' } },
  { to: 'replay', nowMs: 100_000, answer: { kind: 'refused' } },
] as const)('it checks the service and time %o', async (row) => {
  const ctx = await setupTest();

  const answer = await verifyCaller(ctx.request, {
    publicKeys: ctx.publicKeys,
    to: row.to,
    nowMs: row.nowMs,
  });

  expect(answer).toStrictEqual(row.answer);
});

test.each([
  { to: 'features', nowMs: 100_000, kind: 'player' },
  { to: 'game', nowMs: 399_999, kind: 'player' },
  { to: 'game', nowMs: 400_000, kind: 'refused' },
  { to: 'game', nowMs: 99_999, kind: 'refused' },
  { to: 'keys', nowMs: 100_000, kind: 'refused' },
  { to: 'accounts', nowMs: 100_000, kind: 'refused' },
] as const)('it checks player audience and lifetime %o', async (row) => {
  const ctx = await setupTest();

  const token = await signPlayerToken(
    { accountID: 'ada', sessionID: 'session', nowMs: 100_000 },
    { id: 'current', privateKey: ctx.keys.privateKey },
  );

  const request = new Request('http://localhost', {
    headers: { authorization: `Bearer ${token}` },
  });

  const answer = await verifyCaller(request, {
    publicKeys: { ...ctx.publicKeys, players: ctx.publicKeys.services.game },
    to: row.to,
    nowMs: row.nowMs,
  });

  const answers = {
    player: { kind: 'player', accountID: 'ada', sessionID: 'session' },
    refused: { kind: 'refused' },
  } as const;

  expect(answer).toStrictEqual(answers[row.kind]);
});
