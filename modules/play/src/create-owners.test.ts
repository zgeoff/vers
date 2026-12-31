import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { unbuilt } from '@vers/caller';
import { ReplacedError, createQueries, openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createOwners } from './create-owners';
import { gameShape } from './tables';
import { seedNumber } from './test-utils/seed-number';

async function setupTest() {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, gameShape);

  assert.ok(opened.kind === 'opened');

  const file = opened.file;

  onTestFinished(file.close);

  engine.all('CREATE TABLE play_numbers(id TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT', []);
  engine.all("INSERT INTO play_numbers VALUES ('a',0), ('b',0)", []);

  const queries = createQueries<{ play_numbers: { id: string; value: number } }>();
  let nowMs = 0;
  const reads: Array<string> = [];
  const clock = { now: () => nowMs };

  const storage = await import('@vers/ledger');

  const ledger = storage.createLedger(
    file,
    {
      findAccountID: unbuilt,
      isSigned: unbuilt,
      readCraftKey: unbuilt,
      makeCrafted: unbuilt,
      readCounted: unbuilt,
      readInUse: unbuilt,
      createGrantID: unbuilt,
    },
    { limits: {}, retired: [], clock, statNames: [] },
  );

  const owners = createOwners(
    { file, clock, transaction: ledger.transaction },
    (tx, id) => {
      reads.push(id);

      return {
        value:
          tx.all(queries.selectFrom('play_numbers').select('value').where('id', '=', id))[0]
            ?.value ?? 0,
      };
    },
    seedNumber,
  );

  onTestFinished(owners.stop);

  return {
    engine,
    owners,
    reads,
    advance: (elapsedMs: number) => {
      nowMs += elapsedMs;
    },
  };
}

test('it rolls back the ledger and play together when saving play fails', async () => {
  const ctx = await setupTest();

  ctx.engine.all(
    "CREATE TRIGGER refuse BEFORE UPDATE ON play_numbers WHEN NEW.value=1 BEGIN SELECT RAISE(ABORT,'refused'); END",
    [],
  );

  await expect(
    ctx.owners.run('a', (owner) => {
      owner.ledger.addAvatar('a', 'trade');

      owner.play.value = 1;
    }),
  ).rejects.toThrow('refused');

  await ctx.owners.run('a', (owner) => {
    owner.ledger.addAvatar('a', 'trade');

    owner.play.value += 2;
  });

  const saved = await ctx.owners.run('a', (owner) => ({
    value: owner.play.value,
    economy: owner.ledger.readAccount('a').economy,
  }));

  expect(saved).toStrictEqual({ value: 2, economy: 'trade' });
});

test('it keeps active play and drops an owner after a minute idle', async () => {
  const ctx = await setupTest();

  await ctx.owners.run('a', (owner) => {
    owner.play.value = 3;
  });

  await ctx.owners.run('b', (owner) => {
    owner.play.value = 7;
  });

  ctx.advance(59_999);

  await ctx.owners.run('a', (owner) => {
    owner.play.value++;
  });

  ctx.advance(1);

  const values = await ctx.owners.runAll(['b', 'a', 'b'], (rows) =>
    rows.map((owner) => owner.play.value),
  );

  expect({ values, reads: ctx.reads }).toStrictEqual({ values: [7, 4, 7], reads: ['a', 'b', 'b'] });
});

test('it refuses a cached writer after replacement', async () => {
  const ctx = await setupTest();

  await ctx.owners.run('a', (owner) => owner.play.value++);

  ctx.engine.all('UPDATE process SET number=number+1', []);

  await expect(ctx.owners.run('a', (owner) => owner.play.value++)).rejects.toThrow(ReplacedError);
});

test('it keeps the committed state separate from a result retained by the caller', async () => {
  const ctx = await setupTest();
  const result = await ctx.owners.run('a', (owner) => owner.play);

  result.value = 42;

  const stored = await ctx.owners.run('a', (owner) => owner.play.value);

  expect(stored).toBe(0);
});

test('it rolls back work that returns a promise at runtime', async () => {
  const ctx = await setupTest();

  await expect(
    ctx.owners.run<unknown>('a', (owner) => {
      owner.play.value = 5;

      return Promise.resolve(5);
    }),
  ).rejects.toThrow(TypeError);

  const stored = await ctx.owners.run('a', (owner) => owner.play.value);

  expect(stored).toBe(0);
});

test('it forgets both owners when the second save fails', async () => {
  const ctx = await setupTest();

  ctx.engine.all(
    "CREATE TRIGGER refuse BEFORE UPDATE ON play_numbers WHEN NEW.id='b' AND NEW.value=1 BEGIN SELECT RAISE(ABORT,'refused'); END",
    [],
  );

  await expect(
    ctx.owners.runAll(['a', 'b'], (rows) => rows.map((owner) => owner.play.value++)),
  ).rejects.toThrow();

  const values = await ctx.owners.runAll(['a', 'b'], (rows) =>
    rows.map((owner) => owner.play.value),
  );

  expect({ values, reads: ctx.reads }).toStrictEqual({
    values: [0, 0],
    reads: ['a', 'b', 'a', 'b'],
  });
});

test('it rolls back and reloads every owner after a failed group write', async () => {
  const ctx = await setupTest();

  await ctx.owners.run('a', (owner) => {
    owner.play.value = 4;
  });

  await expect(
    ctx.owners.runAll(['b', 'a'], (transactions) => {
      for (const owner of transactions) {
        owner.play.value = 9;
      }

      throw new Error('abort');
    }),
  ).rejects.toThrow('abort');

  const values = await ctx.owners.runAll(['b', 'a'], (transactions) =>
    transactions.map((owner) => owner.play.value),
  );

  expect({ values, reads: ctx.reads }).toStrictEqual({
    values: [0, 4],
    reads: ['a', 'b', 'b', 'a'],
  });
});
