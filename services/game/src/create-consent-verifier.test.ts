import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GameCalls } from '@vers/play';
import { createServiceRoutes } from '@vers/service-http';
import { startTestSigner } from '@vers/test-signer';
import { startRecoveryGame } from '@vers/test-signer/recovery';
import { serviceCallers } from './constants';
import { createConsentVerifier } from './create-consent-verifier';
import { createServicesRouter } from './create-services-router';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'vers-burn-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const service = {
    createConsentVerifier,
    createGameRoutes: (calls: GameCalls) =>
      createServiceRoutes(createServicesRouter(calls.services), serviceCallers),
  };

  return startRecoveryGame(root, service, onTestFinished);
}

test('it keeps the local ledger limits and malformed batch answer over HTTP', async () => {
  const ctx = await setupTest();
  const game = await ctx.start();

  onTestFinished(game.stop);

  const client = ctx.connect(game.url.origin);
  const ids = Array.from({ length: 500 }, (_, index) => String(index));

  const items = await client.ledger.readItems([...ids, 'drop']);

  expect(items).toStrictEqual([]);

  const answer = await client.ledger.submit({ key: 'bad', moves: [], consents: [] });

  expect(answer).toStrictEqual({ kind: 'refused', why: 'malformed' });
});

test.each([
  { name: 'an empty feature', change: { feature: '' } },
  { name: 'an unregistered feature', change: { feature: 'unregistered' } },
  { name: 'no batch', change: { batch: undefined } },
  { name: 'an extra field', change: { extra: true } },
  { name: 'a batch with no moves', change: { batch: { key: 'one', moves: [], consents: [] } } },
])('it rejects a ledger call with $name', async (entry) => {
  const ctx = await setupTest();
  const game = await ctx.start();

  onTestFinished(game.stop);

  const moves = [{ kind: 'release', holdID: 'none' }];
  const input = { feature: 'trial', batch: { key: 'one', moves, consents: [] } };

  const reply = await ctx.connect(game.url.origin).submit({ ...input, ...entry.change });

  expect(reply.status).toBe(400);
});

test.each([
  { name: 'extra batch field', change: (batch: object) => Reflect.set(batch, 'extra', true) },
  {
    name: 'missing consents',
    change: (batch: object) => Reflect.deleteProperty(batch, 'consents'),
  },
  {
    name: 'extra goods field',
    change: (_: object, goods: object) => Reflect.set(goods, 'extra', true),
  },
  {
    name: 'missing goods field',
    change: (_: object, goods: object) => Reflect.deleteProperty(goods, 'counts'),
  },
])('it refuses a signed burn with $name over HTTP', async (entry) => {
  const ctx = await setupTest();

  const session = ctx.signer.startSession('ada');
  const from = { kind: 'avatar', avatarID: 'a' } as const;
  const goods = { items: ['drop'], counts: [] };
  const moves = [{ kind: 'burn' as const, from, goods }];

  const signed = await ctx.signer.signYes(session, {
    feature: 'trial',
    by: 'a',
    key: 'sale',
    moves,
  });

  assert.ok(signed.kind === 'signed');

  const batch = { key: 'sale', moves, consents: [signed.consent] };

  const game = await ctx.start();

  onTestFinished(game.stop);

  const client = ctx.connect(game.url.origin);

  const before = await client.avatar.listGear(null);

  entry.change(batch, goods);

  const answer = await client.ledger.submit(batch);
  const reply = await client.submit({ feature: 'trial', batch });
  const completion = await client.read('trial', 'a', batch.key);
  const after = await client.avatar.listGear(null);

  expect(reply.status).toBe(400);
  expect(answer).toStrictEqual({ kind: 'refused', why: 'malformed' });
  expect(completion).toStrictEqual({ kind: 'absent' });
  expect(before).toHaveLength(1);
  expect(after).toStrictEqual(before);
});

test("it refuses another account's yes for the avatar", async () => {
  const ctx = await setupTest();

  const from = { kind: 'avatar', avatarID: 'a' } as const;
  const moves = [{ kind: 'burn' as const, from, goods: { items: ['drop'], counts: [] } }];
  const ask = { feature: 'trial', by: 'a', key: 'sale', moves };

  const signed = await ctx.signer.signYes(ctx.signer.startSession('ben'), ask);

  assert.ok(signed.kind === 'signed');

  const game = await ctx.start();

  onTestFinished(game.stop);

  const client = ctx.connect(game.url.origin);

  const answer = await client.ledger.submit({ key: 'sale', moves, consents: [signed.consent] });

  expect(answer).toStrictEqual({ kind: 'refused', why: 'no-consent' });
});

test('it recovers the signed burn after losing its reply and restarting the game', async () => {
  const ctx = await setupTest();

  const session = ctx.signer.startSession('ada');
  const from = { kind: 'avatar', avatarID: 'a' } as const;
  const goods = { items: ['drop'], counts: [] };
  const moves = [{ kind: 'burn' as const, from, goods }];

  const signed = await ctx.signer.signYes(session, {
    feature: 'trial',
    by: 'a',
    key: 'sale',
    moves,
  });

  assert.ok(signed.kind === 'signed');

  const batch = { key: 'sale', moves, consents: [signed.consent] };

  const first = await ctx.start();

  try {
    const lost = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(request) {
        const reply = await fetch(new URL(new URL(request.url).pathname, first.url), {
          method: 'POST',
          headers: request.headers,
          body: await request.text(),
        });

        await reply.text();

        return new Response(null, { status: 503 });
      },
    });

    try {
      const before = ctx.connect(first.url.origin);

      const items = await before.ledger.readItems(['drop']);

      expect(items).toStrictEqual([ctx.item]);

      const answer = await ctx.connect(lost.url.origin).ledger.submit(batch);

      expect(answer).toStrictEqual({ kind: 'unknown' });
    } finally {
      await lost.stop(true);
    }
  } finally {
    await first.stop();
  }

  const second = await ctx.start();

  onTestFinished(second.stop);

  const client = ctx.connect(second.url.origin);

  const prior = await client.read('trial', 'a', batch.key);

  const receipt = {
    kind: 'done' as const,
    moved: [{ kind: 'item' as const, itemID: 'drop', from, to: null }],
  };

  expect(prior).toStrictEqual({ kind: 'completed', receipt });

  const retry = await client.ledger.submit(batch);

  expect(retry).toStrictEqual(receipt);

  const after = await client.avatar.listGear(null);

  expect(after).toStrictEqual([]);
});

test('it checks the exact text against only the configured consent keys', async () => {
  const signer = await startTestSigner({ clock: { now: () => 1 }, gameKeys: [], port: 0 });

  onTestFinished(signer.stop);

  const session = signer.startSession('ada');

  const answer = await signer.signYes(session, {
    by: 'a',
    feature: 'trial',
    key: 'one',
    moves: [],
  });

  if (answer.kind !== 'signed') {
    throw new Error('Expected a signed consent');
  }

  const text =
    '{"accountID":"ada","by":"a","feature":"trial","key":"one","moves":[],"untilMs":300001}';

  const players = signer.publicKeys.players;
  const verify = createConsentVerifier([...players, ...signer.publicKeys.yeses]);
  const consent = answer.consent;

  await expect(verify.isSigned(consent, text)).resolves.toBe(true);
  await expect(verify.isSigned(consent, text.replace('one', 'two'))).resolves.toBe(false);
  await expect(createConsentVerifier(players).isSigned(consent, text)).resolves.toBe(false);

  const malformed = { ...consent, signature: `${consent.signature}=` };

  await expect(verify.isSigned(malformed, text)).resolves.toBe(false);
});
