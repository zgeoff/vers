import type { CommittedBatch } from '@vers/ledger-checks';

interface Count {
  name: string;
  amount: number;
}

interface Mint {
  to: string;
  items: ReadonlyArray<{ id: string }>;
  counts: ReadonlyArray<Count>;
}

interface Submission {
  key: string;
  moves: ReadonlyArray<Mint>;
}

interface FilePort<T> {
  run: (work: (tx: T) => unknown) => unknown;
}

interface Transaction<S extends Submission = Submission> {
  readAccount: (id: string) => { counts: ReadonlyArray<Count> };
  listGear: (id: string, after: string | null) => ReadonlyArray<{ item: { id: string } }>;
  readBatch: (key: string) => unknown;
  submit: (batch: S) => { kind: string };
}

interface LedgerPort<T, S extends Submission> {
  transaction: (tx: T) => Transaction<S>;
}

export function observeTransactions<T extends object, S extends Submission>(
  file: FilePort<T>,
  ledger: LedgerPort<T, S>,
  committed: Array<CommittedBatch & { key: string; feature?: string }> = [],
) {
  type Batch = CommittedBatch & { key: string; feature?: string };

  const pending = new WeakMap<T, Array<Batch>>();

  const run = file.run.bind(file);
  const transaction = ledger.transaction.bind(ledger);

  file.run = (work) => {
    const writes: Array<Batch> = [];

    const result = run((tx) => {
      pending.set(tx, writes);

      try {
        return work(tx);
      } finally {
        pending.delete(tx);
      }
    });

    committed.push(...writes);

    return result;
  };

  ledger.transaction = (tx) => {
    const original = transaction(tx);

    return {
      ...original,
      submit(batch) {
        const writes = pending.get(tx);

        if (!writes) {
          throw new Error('No active transaction');
        }

        const owners = new Set(batch.moves.map((move) => move.to));

        const before = readState(original, owners);
        const existing = original.readBatch(batch.key);
        const answer = original.submit(batch);
        const after = readState(original, owners);
        const moves: Array<CommittedBatch['moves'][number]> = [];

        if (existing === null && answer.kind === 'done') {
          for (const move of batch.moves) {
            for (const item of move.items) {
              moves.push({ kind: 'item', itemID: item.id, from: null, to: move.to });
            }

            for (const count of move.counts) {
              moves.push({
                kind: 'count',
                name: count.name,
                amount: count.amount,
                from: null,
                to: move.to,
              });
            }
          }

          writes.push({ key: batch.key, before, after, moves, consents: [] });
        } else if (!Bun.deepEquals(before, after)) {
          throw new Error('Recorded or refused operation changed goods');
        }

        return answer;
      },
    };
  };

  return committed;
}

export function readState(tx: Pick<Transaction, 'listGear' | 'readAccount'>, owners: Set<string>) {
  const items: Array<{ owner: string; itemID: string }> = [];
  const counts: Array<Count & { owner: string }> = [];

  for (const owner of owners) {
    for (const count of tx.readAccount(owner).counts) {
      counts.push({ owner, ...count });
    }

    let after: string | null = null;

    while (true) {
      const page = tx.listGear(owner, after);

      if (page.length === 0) {
        break;
      }

      for (const row of page) {
        const item = row.item;

        if (item.id === after) {
          throw new Error('Repeated gear cursor');
        }

        items.push({ owner, itemID: item.id });

        after = item.id;
      }
    }
  }

  return { items, counts };
}
