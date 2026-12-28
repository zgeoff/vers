import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { FeatureLedger, createLedger } from '@vers/ledger';
import type { Boot } from '@vers/link-http';
import { readState } from './src/observe-transactions.ts';
import type { observeTransactions } from './src/observe-transactions.ts';

type Batches = ReturnType<typeof observeTransactions>;

interface LedgerFile {
  run: Parameters<typeof createLedger>[0]['run'];
}

interface Context {
  approvals: Map<string, unknown>;
  clock: Boot['clock'];
}

type Batch = Parameters<FeatureLedger['submit']>[0];

export function observeShop(
  file: LedgerFile,
  ledger: ReturnType<typeof createLedger>,
  batches: Batches,
  context: Context,
) {
  const current = new AsyncLocalStorage<Batch>();

  const feature = ledger.feature.bind(ledger);

  ledger.feature = (name) => {
    const port = feature(name);

    if (name !== 'shop') {
      return port;
    }

    return {
      ...port,
      submit: (batch) => current.run(structuredClone(batch), () => port.submit(batch)),
    };
  };

  const run = file.run.bind(file);

  const seen = new Set(batches.filter((row) => row.feature === 'shop').map((row) => row.key));

  file.run = (work) => {
    const batch = current.getStore();

    if (!batch) {
      return run(work);
    }

    const records: Batches = [];

    const result = run((tx) => {
      const [burn, give] = batch.moves;

      assert.ok(
        burn?.kind === 'burn' &&
          burn.from.kind === 'avatar' &&
          give?.kind === 'give' &&
          give.to.kind === 'avatar',
      );

      const recipient = give.to.avatarID;
      const owner = burn.from.avatarID;

      const owners = new Set([owner, give.to.avatarID]);

      const port = ledger.transaction(tx);
      const before = readState(port, owners);
      const value = work(tx);
      const after = readState(port, owners);

      if (
        value !== null &&
        typeof value === 'object' &&
        'answer' in value &&
        value.answer !== null &&
        typeof value.answer === 'object' &&
        'kind' in value.answer &&
        value.answer.kind === 'done' &&
        !seen.has(batch.key)
      ) {
        const moves = [
          ...burn.goods.items.map((itemID) => ({
            kind: 'item' as const,
            itemID,
            from: owner,
            to: null,
          })),
          ...give.goods.counts.map((count) => ({
            kind: 'count' as const,
            name: count.name,
            amount: count.amount,
            from: null,
            to: recipient,
          })),
        ];

        const consents = [];

        for (const yes of batch.consents) {
          const approval = context.approvals.get(yes.signature);

          if (
            yes.untilMs > context.clock.now() &&
            Bun.deepEquals(approval, { key: batch.key, moves: batch.moves, yes })
          ) {
            consents.push({ owner: yes.by, moves: structuredClone(moves) });
          }
        }

        records.push({ feature: 'shop', key: batch.key, before, after, moves, consents });
      } else {
        assert.deepEqual(after, before);
      }

      return value;
    });

    for (const record of records) {
      seen.add(record.key);
      batches.push(record);
    }

    return result;
  };
}
