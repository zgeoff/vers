import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gameShape } from '@vers/game-tables';
import type { Mint } from '@vers/ledger';
import type { Batch } from '@vers/ledger-contract';
import { ReplacedError, openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import * as reporting from '../../../modules/ownership/ledger/src/storage/record-answer';
import { createPorts, createTrialLedger } from './create-trial-ledger';
import { runStoredCases } from './run-stored-cases';
import { runStoredSeed } from './run-stored-seed';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'ledger-'));
  const path = join(directory, 'game.db');
  let nowMs = 1;
  const ports = createPorts();
  let fail = false;

  const open = () => {
    const engine = openBunEngine(path);

    const opened = openFile(
      {
        ...engine,
        all(sql, values) {
          if (values.length > 32_766) {
            throw new Error('too many SQL variables');
          }

          if (fail && sql === 'COMMIT') {
            fail = false;
            throw new Error('commit failed');
          }

          return engine.all(sql, values);
        },
      },
      gameShape,
    );

    if (opened.kind !== 'opened') {
      throw new Error(opened.kind);
    }

    const file = opened.file;
    const ledger = createTrialLedger(file, ports, () => nowMs);

    return { file, ledger, engine };
  };

  let current = open();

  onTestFinished(() => {
    current.file.close();

    rmSync(directory, { recursive: true, force: true });
  });

  current.file.run((tx) => {
    const ledger = current.ledger.transaction(tx);

    ledger.addAvatar('ada', 'trade');
    ledger.addAvatar('bo', 'trade');
  });

  const mintSword = () => {
    current.file.run((tx) =>
      current.ledger.transaction(tx).submit({
        key: 'initial',
        moves: [
          {
            kind: 'mint',
            to: 'ada',
            items: [
              {
                id: 'sword',
                class: 'weapon',
                base: 'old',
                baseLines: [],
                affixes: [],
                madeFrom: [],
              },
            ],
            counts: [],
          },
          { kind: 'mint', to: 'bo', items: [], counts: [{ name: 'gold', amount: 5 }] },
        ],
      }),
    );
  };

  const craft: Batch = {
    key: 'craft',
    moves: [{ kind: 'craft', by: 'ada', itemID: 'sword', craft: 'add', revision: '1' }],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 20 }],
  };

  return {
    failCommit: () => {
      fail = true;
    },
    mintSword,
    craft,
    ...current,
    ports,
    setTime: (value: number) => {
      nowMs = value;
    },
    reopen: () => {
      current.file.close();

      current = open();

      return current;
    },
  };
}

test('it reopens the original equipment lines and mint receipt after crafting', async () => {
  const ctx = setupTest();

  const sword: Mint['items'][number] = {
    id: 'sword',
    class: 'weapon',
    base: 'old',
    baseLines: [{ stat: 'fight/damage', amount: 8 }],
    affixes: [{ affix: 'lost', roll: 123, line: { stat: 'fight/life', amount: 4 } }],
    madeFrom: [],
  };

  ctx.file.run((tx) =>
    ctx.ledger
      .transaction(tx)
      .submit({ key: 'pay', moves: [{ kind: 'mint', to: 'ada', items: [sword], counts: [] }] }),
  );

  await ctx.ledger.feature('market').submit({
    key: 'craft',
    moves: [{ kind: 'craft', by: 'ada', itemID: 'sword', craft: 'add', revision: '1' }],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 20 }],
  });

  const next = ctx.reopen();

  expect(
    next.file.run((tx) => {
      const ledger = next.ledger.transaction(tx);

      return [
        ledger.readBatch('pay'),
        ledger.readRight('ada', 'sword'),
        ledger.readRight('ada', 'new'),
      ];
    }),
  ).toStrictEqual([
    { items: [sword], counts: [] },
    null,
    { item: { ...sword, id: 'new', madeFrom: ['sword'] }, lentBy: null },
  ]);
});

test('it rolls ownership and the batch key back with the enclosing save', () => {
  const ctx = setupTest();
  const report = spyOn(reporting, 'recordAnswer');

  onTestFinished(() => {
    report.mockRestore();
  });

  expect(() =>
    ctx.file.run((tx) => {
      ctx.ledger.transaction(tx).submit({
        key: 'pay',
        moves: [{ kind: 'mint', to: 'ada', items: [], counts: [{ name: 'gold', amount: 5 }] }],
      });

      throw new Error('abort');
    }),
  ).toThrow('abort');

  expect(report).toHaveBeenCalledTimes(0);
  expect(ctx.file.run((tx) => ctx.ledger.transaction(tx).readBatch('pay'))).toBeNull();
});

test('it checks expiry after waiting for the signature', async () => {
  const ctx = setupTest();

  ctx.file.run((tx) =>
    ctx.ledger.transaction(tx).submit({
      key: 'pay',
      moves: [{ kind: 'mint', to: 'ada', items: [], counts: [{ name: 'gold', amount: 5 }] }],
    }),
  );

  const result = ctx.ledger.feature('market').submit({
    key: 'burn',
    moves: [
      {
        kind: 'burn',
        from: { kind: 'avatar', avatarID: 'ada' },
        goods: { items: [], counts: [{ name: 'gold', amount: 1 }] },
      },
    ],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 5 }],
  });

  ctx.setTime(5);

  const answer = await result;

  expect(answer).toStrictEqual({ kind: 'refused', why: 'no-consent' });
});

test('it refuses an unregistered feature', () => {
  const ctx = setupTest();

  expect(() => ctx.ledger.feature('constructor')).toThrow();
});

test.each(Array.from({ length: 100 }, (_, index) => index + 1))(
  'it checks 100 stored batches for seed %i',
  async (seed) => {
    const opened = openFile(openBunEngine(':memory:'), gameShape);

    if (opened.kind !== 'opened') {
      throw new Error(opened.kind);
    }

    onTestFinished(opened.file.close);

    const result = await runStoredSeed(opened.file, seed);

    expect(result.batches).toBe(100);
  },
);

test('it returns a completed sale even when signature checks are down', async () => {
  const ctx = setupTest();

  ctx.mintSword();

  const market = ctx.ledger.feature('market');
  const price = { name: 'gold', amount: 5 };

  await market.submit({
    key: 'list',
    moves: [
      {
        kind: 'hold',
        holdID: 'listing',
        owner: { kind: 'avatar', avatarID: 'ada' },
        itemID: 'sword',
        terms: [{ kind: 'sell', to: 'anyone', for: price }],
      },
    ],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 20 }],
  });

  const batch: Batch = {
    key: 'sale',
    moves: [{ kind: 'sell', holdID: 'listing', itemID: 'sword', to: 'bo', price }],
    consents: [{ by: 'bo', signature: 'ok', untilMs: 20 }],
  };

  const receipt = await market.submit(batch);

  expect(receipt.kind).toBe('done');

  Object.assign(ctx.ports, { isSigned: () => Promise.reject(new Error('signatures unavailable')) });

  const changed = await market.submit({
    ...batch,
    moves: [{ kind: 'release', holdID: 'listing' }],
  });

  expect(changed).toStrictEqual({ kind: 'refused', why: 'key-used' });

  const withoutConsent = await market.submit({ ...batch, consents: [] });

  expect(withoutConsent).toStrictEqual(receipt);

  const retry = await market.submit(batch);

  expect(retry).toStrictEqual(receipt);
});

test('it returns the craft receipt after reopening without a key service', async () => {
  const ctx = setupTest();

  ctx.mintSword();

  const receipt = await ctx.ledger.feature('market').submit(ctx.craft);

  expect(receipt.kind).toBe('done');

  const next = ctx.reopen();
  let calls = 0;

  Object.assign(ctx.ports, {
    readCraftKey: () => {
      calls += 1;
      throw new Error('keys unavailable');
    },
  });

  const retry = await next.ledger.feature('market').submit(ctx.craft);

  expect(calls).toBe(0);
  expect(retry).toStrictEqual(receipt);
});

test('it leaves the craft retryable when the key request rejects', async () => {
  const ctx = setupTest();

  ctx.mintSword();

  const market = ctx.ledger.feature('market');
  const readCraftKey = ctx.ports.readCraftKey;

  Object.assign(ctx.ports, { readCraftKey: () => Promise.reject(new Error('keys unavailable')) });

  const unavailable = await market.submit(ctx.craft);

  expect(unavailable).toStrictEqual({ kind: 'unknown' });

  const gear = await ctx.ledger.avatar('ada').listGear(null);

  expect(gear.map((row) => row.item.id)).toStrictEqual(['sword']);

  Object.assign(ctx.ports, { readCraftKey });

  const retry = await market.submit(ctx.craft);

  expect(retry.kind).toBe('done');
});

test('it rejects every asynchronous read after owner replacement', async () => {
  const ctx = setupTest();
  const market = ctx.ledger.feature('market');
  const avatar = ctx.ledger.avatar('ada');

  ctx.engine.all('UPDATE process SET number=99', []);

  await expect(avatar.readAccount()).rejects.toThrow(ReplacedError);
  await expect(avatar.listGear(null)).rejects.toThrow(ReplacedError);
  await expect(market.readHold('listing')).rejects.toThrow(ReplacedError);
  await expect(market.listHolds(null)).rejects.toThrow(ReplacedError);
  await expect(market.readItems(['sword'])).rejects.toThrow(ReplacedError);
});

test('it keeps a burn within the browser binding limit', async () => {
  const ctx = setupTest();

  const answer = await ctx.ledger.feature('market').submit({
    key: 'big',
    moves: [
      {
        kind: 'burn',
        from: { kind: 'avatar', avatarID: 'ada' },
        goods: { items: Array.from({ length: 40_000 }, (_, index) => String(index)), counts: [] },
      },
    ],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 20 }],
  });

  expect(answer).toStrictEqual({ kind: 'refused', why: 'not-yours' });
});

test('it records issuance only after SQLite commits', async () => {
  const ctx = setupTest();
  const market = ctx.ledger.feature('market');

  const batch: Batch = {
    key: 'quest',
    moves: [
      {
        kind: 'give',
        from: { kind: 'faucet', reason: 'quest' },
        to: { kind: 'avatar', avatarID: 'ada' },
        goods: { items: [], counts: [{ name: 'gold', amount: 5 }] },
      },
    ],
    consents: [],
  };

  const report = spyOn(reporting, 'recordAnswer');

  onTestFinished(() => {
    report.mockRestore();
  });

  ctx.failCommit();

  await expect(market.submit(batch)).rejects.toThrow('commit failed');

  expect(report).toHaveBeenCalledTimes(0);

  const result = await market.submit(batch);

  expect(result.kind).toBe('done');
  expect(report).toHaveBeenCalledTimes(1);
});

test('it runs the named ledger cases, restore and large burn on Bun SQLite', async () => {
  const count = await runStoredCases(() => openBunEngine(':memory:'));

  expect(count).toBe(119);
});
