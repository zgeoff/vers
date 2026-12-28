import { expect, test } from 'bun:test';
import { observeTransactions } from './observe-transactions';

function setupTest() {
  let amount = 0;

  const file = {
    run(work: (tx: object) => void) {
      const before = amount;

      try {
        work({});
      } catch (error) {
        amount = before;
        throw error;
      }
    },
  };

  const ledger = {
    transaction: (_tx: object) => ({
      readBatch: () => (amount ? {} : null),
      readAccount: () => ({ counts: amount ? [{ name: 'gold', amount }] : [] }),
      listGear: () => [],
      submit: (_batch: unknown) => {
        amount ||= 2;

        return { kind: 'done' };
      },
    }),
  };

  const batches = observeTransactions(file, ledger);

  const submit = (tx: object) =>
    ledger.transaction(tx).submit({
      key: 'close',
      moves: [{ kind: 'mint', to: 'a', items: [], counts: [{ name: 'gold', amount: 2 }] }],
    });

  return { file, submit, batches };
}

test('it publishes a mint only after commit and ignores the recorded retry', () => {
  const context = setupTest();

  context.file.run((tx) => {
    context.submit(tx);
    context.submit(tx);

    expect(context.batches).toHaveLength(0);
  });

  context.file.run((tx) => {
    context.submit(tx);
  });

  expect(context.batches).toStrictEqual([
    {
      key: 'close',
      before: { items: [], counts: [] },
      after: { items: [], counts: [{ owner: 'a', name: 'gold', amount: 2 }] },
      moves: [{ kind: 'count', name: 'gold', amount: 2, from: null, to: 'a' }],
      consents: [],
    },
  ]);
});

test('it discards a rolled back mint and observes the successful retry', () => {
  const context = setupTest();

  expect(() => {
    context.file.run((tx) => {
      context.submit(tx);
      throw new Error('rollback');
    });
  }).toThrow('rollback');

  expect(context.batches).toHaveLength(0);

  context.file.run((tx) => {
    context.submit(tx);
  });

  expect(context.batches).toHaveLength(1);
});
