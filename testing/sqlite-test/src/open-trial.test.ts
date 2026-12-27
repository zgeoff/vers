import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBunEngine } from '@vers/sqlite-bun';
import { openTrial } from './open-trial';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'trial-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const path = join(directory, 'trial.db');
  const engine = openBunEngine(path);

  onTestFinished(engine.close);

  return { engine, path };
}

test('it publishes a receipt only after 100 forced writes and the first half of the next', () => {
  const ctx = setupTest();
  const trial = openTrial(ctx.engine, 'first');

  expect(() =>
    trial.arm((receipt) => {
      expect(receipt).toStrictEqual({
        id: 'first',
        answered: 100,
        inFlight: 101,
        durationMs: expect.toBeArrayOfSize(100),
      });

      expect(ctx.engine.all('SELECT count(*) AS total FROM probe', [])).toStrictEqual([
        { total: 201 },
      ]);

      const other = openBunEngine(ctx.path);

      onTestFinished(other.close);

      expect(other.all('SELECT count(*) AS total FROM probe', [])).toStrictEqual([{ total: 200 }]);
      throw new Error('interrupt');
    }),
  ).toThrow('interrupt');
});

test.each([
  'DELETE FROM probe WHERE sequence=10',
  'UPDATE probe SET part=3 WHERE sequence=20 AND part=1',
  "INSERT INTO probe VALUES ('first',101,1)",
])('it detects an incomplete or wrong recovery after %s', (statement) => {
  const ctx = setupTest();
  const trial = openTrial(ctx.engine, 'first');

  trial.write();
  ctx.engine.all(statement, []);

  expect(() => trial.verify()).toThrow('recovery');
});

test('it rejects a receipt from another trial even with the right count', () => {
  const ctx = setupTest();
  const trial = openTrial(ctx.engine, 'first');

  trial.write();

  const other = openTrial(ctx.engine, 'other');

  expect(() => other.verify()).toThrow('recovery');
});

test('it detects a first row committed early inside run', () => {
  const ctx = setupTest();

  const trial = openTrial(
    {
      ...ctx.engine,
      all: (sql, values) => {
        const rows = ctx.engine.all(sql, values);

        if (sql.startsWith('insert into "probe"') && values.includes(101)) {
          ctx.engine.all('COMMIT', []);
          ctx.engine.all('BEGIN IMMEDIATE', []);
        }

        return rows;
      },
    },
    'first',
  );

  expect(() =>
    trial.arm(() => {
      throw new Error('interrupt');
    }),
  ).toThrow('interrupt');

  expect(() => trial.verify()).toThrow('recovery');
});
