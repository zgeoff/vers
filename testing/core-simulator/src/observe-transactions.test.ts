import { expect, test } from 'bun:test';
import { observeTransactions } from './observe-transactions';

function setupTest() {
  let pending = false;
  let committed = false;
  const published: Array<string> = [];

  const engine = {
    close: () => {},
    all: (sql: string) => {
      if (sql === 'INSERT mint') {
        pending = !committed;
      }

      if (sql === 'ROLLBACK') {
        pending = false;
      }

      if (sql === 'COMMIT' && pending) {
        committed = true;
        pending = false;
      }

      return [{ changed: Number(pending) }];
    },
  };

  const lease = observeTransactions(
    engine,
    () => false,
    () => {
      published.push('mint');
    },
  );

  return { published, all: (sql: string) => lease.all(sql, []) };
}

test('it publishes a mint only after commit and ignores the recorded retry', () => {
  const context = setupTest();

  context.all('BEGIN IMMEDIATE');
  context.all('INSERT mint');

  expect(context.published).toHaveLength(0);

  context.all('COMMIT');
  context.all('BEGIN IMMEDIATE');
  context.all('INSERT mint');
  context.all('COMMIT');

  expect(context.published).toStrictEqual(['mint']);
});

test('it discards a rolled back mint and observes the successful retry', () => {
  const context = setupTest();

  context.all('BEGIN IMMEDIATE');
  context.all('INSERT mint');
  context.all('ROLLBACK');

  expect(context.published).toHaveLength(0);

  context.all('BEGIN IMMEDIATE');
  context.all('INSERT mint');
  context.all('COMMIT');

  expect(context.published).toStrictEqual(['mint']);
});

test('it rolls back and fences a crashed writer synchronously', () => {
  const calls: Array<string> = [];

  const lease = observeTransactions(
    {
      close: () => {},
      all: (sql) => {
        calls.push(sql);

        return [{ changed: 1 }];
      },
    },
    () => true,
    () => {
      throw new Error('published');
    },
  );

  lease.all('BEGIN IMMEDIATE', []);
  lease.all('INSERT mint', []);

  expect(() => lease.all('COMMIT', [])).toThrow('Interrupted');
  expect(() => lease.all('INSERT late', [])).toThrow('Stopped');
  expect(calls.at(-1)).toBe('ROLLBACK');
});
