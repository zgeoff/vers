import { expect, test } from 'bun:test';
import { exportSPKI, generateKeyPair } from 'jose';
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
