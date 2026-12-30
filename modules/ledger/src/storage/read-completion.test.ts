import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openFile } from '@vers/sqlite';
import { createTrialLedger } from '../test-utils/create-trial-ledger';
import { ledgerShape } from '../test-utils/ledger-shape';
import { openLedgerEngine } from '../test-utils/open-ledger-engine';

function setupTest() {
  const opened = openFile(openLedgerEngine(), ledgerShape);

  assert.ok(opened.kind === 'opened');

  onTestFinished(opened.file.close);

  const ledger = createTrialLedger(opened.file);

  return { file: opened.file, ledger };
}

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
])('it refuses a local burn with $name', async (entry) => {
  const ctx = setupTest();

  ctx.file.run((tx) => {
    const accounts = ctx.ledger.transaction(tx);

    accounts.addAvatar('ada', 'trade');

    accounts.submit({
      key: 'seed',
      moves: [{ kind: 'mint', to: 'ada', items: [], counts: [{ name: 'gold', amount: 5 }] }],
    });
  });

  const avatar = ctx.ledger.avatar('ada');

  const before = await avatar.readAccount();

  expect(before.counts).toStrictEqual([{ name: 'gold', amount: 5, grantID: expect.any(String) }]);

  const goods = { items: [], counts: [{ name: 'gold', amount: 2 }] };
  const move = { kind: 'burn', from: { kind: 'avatar', avatarID: 'ada' }, goods } as const;

  const batch = {
    key: 'sale',
    moves: [move],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 10 }],
  };

  entry.change(batch, goods);

  const answer = await ctx.ledger.feature('market').submit(batch);
  const completion = await ctx.ledger.readCompletion('market', 'ada', batch.key);
  const after = await avatar.readAccount();

  expect(answer).toStrictEqual({ kind: 'refused', why: 'malformed' });
  expect(completion).toStrictEqual({ kind: 'absent' });
  expect(after).toStrictEqual(before);
});

test('it keeps a completion pending on unreadable records and replaced files', async () => {
  const engine = openLedgerEngine();
  const opened = openFile(engine, ledgerShape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  onTestFinished(opened.file.close);

  const ledger = createTrialLedger(opened.file);

  engine.all('INSERT INTO ledger_batches VALUES (?,?,?,?,?,?)', [
    'market',
    'one',
    '[',
    '[]',
    '[]',
    1,
  ]);

  const corrupt = await ledger.readCompletion('market', 'ada', 'one');

  expect(corrupt).toStrictEqual({ kind: 'unknown' });

  engine.all('UPDATE process SET number=number+1', []);

  const stale = await ledger.readCompletion('market', 'ada', 'missing');

  expect(stale).toStrictEqual({ kind: 'unknown' });
});

test('it recovers only the required signer’s receipt under the original feature', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vers-receipt-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const path = join(root, 'game.db');
  const opened = openFile(openLedgerEngine(path), ledgerShape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  let current = opened.file;

  onTestFinished(() => {
    current.close();
  });

  const ledger = createTrialLedger(opened.file);

  opened.file.run((tx) => {
    const accounts = ledger.transaction(tx);

    accounts.addAvatar('ada', 'trade');
    accounts.addAvatar('bo', 'trade');

    accounts.submit({
      key: 'initial',
      moves: [{ kind: 'mint', to: 'ada', items: [], counts: [{ name: 'gold', amount: 5 }] }],
    });
  });

  const goods = { items: [], counts: [{ name: 'gold', amount: 2 }] };

  const batch = {
    key: 'one',
    moves: [{ kind: 'burn', from: { kind: 'avatar', avatarID: 'ada' }, goods }],
    consents: [
      { by: 'bo', signature: 'ok', untilMs: 10 },
      { by: 'ada', signature: 'ok', untilMs: 10 },
    ],
  } as const;

  const receipt = await ledger.feature('market').submit(batch);

  if (receipt.kind !== 'done') {
    throw new Error('Expected a completed burn');
  }

  const recovered = await ledger.readCompletion('market', 'ada', 'one');

  expect(recovered).toStrictEqual({ kind: 'completed', receipt });

  const other = await ledger.readCompletion('market', 'bo', 'one');

  expect(other).toStrictEqual({ kind: 'unknown' });

  const missing = await ledger.readCompletion('market', 'ada', 'missing');

  expect(missing).toStrictEqual({ kind: 'absent' });

  const wrong = await ledger.readCompletion('another', 'ada', 'one');

  expect(wrong).toStrictEqual({ kind: 'unknown' });

  const olderOffer = structuredClone(batch);

  opened.file.close();

  const engine = openLedgerEngine(path);
  const reopened = openFile(engine, ledgerShape);

  if (reopened.kind !== 'opened') {
    throw new Error(reopened.kind);
  }

  current = reopened.file;

  const restarted = createTrialLedger(current);

  const prior = await restarted.readCompletion('market', 'ada', olderOffer.key);

  expect(prior).toStrictEqual({ kind: 'completed', receipt });

  const retry = await restarted.feature('market').submit(olderOffer);

  expect(retry).toStrictEqual(receipt);

  expect(engine.all('SELECT key FROM ledger_batches WHERE feature = ?', ['market'])).toStrictEqual([
    { key: 'one' },
  ]);

  const account = await restarted.avatar('ada').readAccount();

  expect(account.counts.map((count) => count.amount)).toStrictEqual([3]);
});
