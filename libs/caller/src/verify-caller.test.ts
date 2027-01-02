import { expect, test } from 'bun:test';
import { SignJWT, exportSPKI, generateKeyPair } from 'jose';
import type { JWTPayload } from 'jose';
import { signPlayerToken } from './sign-player-token';
import { signServiceToken } from './sign-service-token';
import { verifyCaller } from './verify-caller';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519');

  const game = [await exportSPKI(keys.publicKey)];

  const publicKeys = {
    players: [],
    yeses: [],
    services: { game, features: [], operator: [], release: [], web: [] },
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
  { to: 'keys', nowMs: 99_999, answer: { kind: 'service', from: 'game' } },
  { to: 'keys', nowMs: 95_000, answer: { kind: 'service', from: 'game' } },
  { to: 'keys', nowMs: 94_999, answer: { kind: 'refused' } },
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
  { player: { accountID: 'ada', sessionID: 'session' } },
  { player: { accountID: 'ada', sessionID: null } },
])('it names the player that the web service acts for, %o', async (row) => {
  const ctx = await setupTest();

  const token = await signServiceToken({
    from: 'web',
    to: 'accounts',
    nowMs: 100_000,
    player: row.player,
    privateKey: ctx.keys.privateKey,
  });

  const request = new Request('http://localhost', {
    headers: { authorization: `Bearer ${token}` },
  });

  const answer = await verifyCaller(request, {
    publicKeys: {
      ...ctx.publicKeys,
      services: { ...ctx.publicKeys.services, web: ctx.publicKeys.services.game },
    },
    to: 'accounts',
    nowMs: 100_000,
  });

  expect(answer).toStrictEqual({ kind: 'service', from: 'web', player: row.player });
});

test.each([
  { fault: 'a player from the game', claims: { iss: 'game', aud: 'accounts', sub: 'ada' } },
  { fault: 'a player for the game', claims: { iss: 'web', aud: 'game', sub: 'ada' } },
  { fault: 'a session of no player', claims: { iss: 'web', aud: 'accounts', sid: 'session' } },
  { fault: 'a player with no name', claims: { iss: 'web', aud: 'accounts', sub: '' } },
] as const)('it refuses $fault in a service token', async (row) => {
  const ctx = await setupTest();

  const token = await new SignJWT({ kind: 'service', iat: 100, exp: 160, ...row.claims })
    .setProtectedHeader({ alg: 'EdDSA' })
    .sign(ctx.keys.privateKey);

  const request = new Request('http://localhost', {
    headers: { authorization: `Bearer ${token}` },
  });

  const answer = await verifyCaller(request, {
    publicKeys: {
      ...ctx.publicKeys,
      services: { ...ctx.publicKeys.services, web: ctx.publicKeys.services.game },
    },
    to: row.claims.aud,
    nowMs: 100_000,
  });

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test.each([
  { use: 'play', to: 'features', nowMs: 100_000, kind: 'player' },
  { use: 'play', to: 'game', nowMs: 399_999, kind: 'player' },
  { use: 'play', to: 'game', nowMs: 400_000, kind: 'refused' },
  { use: 'play', to: 'game', nowMs: 95_000, kind: 'player' },
  { use: 'play', to: 'game', nowMs: 94_999, kind: 'refused' },
  { use: 'play', to: 'keys', nowMs: 100_000, kind: 'refused' },
  { use: 'play', to: 'accounts', nowMs: 100_000, kind: 'refused' },
  { use: 'takeDevice', to: 'game', nowMs: 159_999, kind: 'player' },
  { use: 'takeDevice', to: 'game', nowMs: 160_000, kind: 'refused' },
  { use: 'takeDevice', to: 'features', nowMs: 100_000, kind: 'refused' },
  { use: 'deleteAvatar', to: 'accounts', nowMs: 100_000, kind: 'refused' },
] as const)('it checks player audience and lifetime %o', async (row) => {
  const ctx = await setupTest();

  const token = await signPlayerToken(
    { accountID: 'ada', sessionID: 'session', use: row.use, nowMs: 100_000 },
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
    player: { kind: 'player', accountID: 'ada', sessionID: 'session', use: row.use },
    refused: { kind: 'refused' },
  } as const;

  expect(answer).toStrictEqual(answers[row.kind]);
});

test.each([
  { fault: 'an account token that names no call', claims: { aud: 'game-account' } },
  {
    fault: 'an account token that names another call',
    claims: { aud: 'game-account', call: 'deliver' },
  },
  {
    fault: 'an account token that lasts as long as a play token',
    claims: { aud: 'game-account', call: 'takeDevice', exp: 400 },
  },
  {
    fault: 'a play token that also names a call',
    claims: { aud: ['features', 'game'], call: 'takeDevice', exp: 400 },
  },
  { fault: 'a play token for the game alone', claims: { aud: 'game', exp: 400 } },
] satisfies ReadonlyArray<{ fault: string; claims: JWTPayload }>)(
  'it refuses $fault, though accounts signed it',
  async (row) => {
    const ctx = await setupTest();

    const session = { iss: 'accounts', sub: 'ada', sid: 'session', iat: 100, exp: 160 };
    const claims: JWTPayload = { ...session, ...row.claims };

    const token = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'EdDSA' })
      .sign(ctx.keys.privateKey);

    const request = new Request('http://localhost', {
      headers: { authorization: `Bearer ${token}` },
    });

    const answer = await verifyCaller(request, {
      publicKeys: { ...ctx.publicKeys, players: ctx.publicKeys.services.game },
      to: 'game',
      nowMs: 100_000,
    });

    expect(answer).toStrictEqual({ kind: 'refused' });
  },
);
