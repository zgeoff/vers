import { isDeepStrictEqual } from 'node:util';

interface Snapshot {
  readonly items: ReadonlyArray<{ itemID: string; owner: string }>;
  readonly counts: ReadonlyArray<{ owner: string; name: string; amount: number }>;
}

// `isOnTerms` is a sale on the terms that the seller agreed to earlier, which needs no yes from them
type Move =
  | ({ from: string | null; to: string | null } & (
      | { kind: 'item'; itemID: string; isOnTerms?: true }
      | { kind: 'count'; name: string; amount: number }
    ))

  // an item that its owner sets aside, and still has
  | { kind: 'hold'; itemID: string; from: string };

export interface CommittedBatch {
  readonly before: Snapshot;
  readonly after: Snapshot;
  readonly moves: ReadonlyArray<Move>;
  readonly consents: ReadonlyArray<{ owner: string; moves: ReadonlyArray<Move> }>;
}

export function checkCommittedBatch(batch: CommittedBatch) {
  const errors = new Set<string>();
  const owners = new Map<string, string>();
  const balances = new Map<string, number>();

  for (const item of batch.before.items) {
    if (!item.owner || owners.has(item.itemID)) {
      errors.add(`item ${item.itemID}`);
    }

    owners.set(item.itemID, item.owner);
  }

  for (const count of batch.before.counts) {
    const key = JSON.stringify([count.owner, count.name]);

    if (balances.has(key) || !Number.isSafeInteger(count.amount) || count.amount <= 0) {
      errors.add(`count ${count.owner}/${count.name}`);
    }

    balances.set(key, count.amount);
  }

  for (const move of batch.moves) {
    if (
      move.from !== null &&
      !(move.kind === 'item' && move.isOnTerms) &&
      !batch.consents.some(
        (entry) => entry.owner === move.from && isDeepStrictEqual(entry.moves, batch.moves),
      )
    ) {
      errors.add(`consent ${move.from}`);
    }

    if (move.kind === 'hold') {
      if (owners.get(move.itemID) !== move.from) {
        errors.add(`item ${move.itemID}`);
      }

      continue;
    }

    if (move.kind === 'item') {
      if ((owners.get(move.itemID) ?? null) !== move.from || move.from === move.to) {
        errors.add(`item ${move.itemID}`);
      }

      if (move.to === null) {
        owners.delete(move.itemID);
      } else {
        owners.set(move.itemID, move.to);
      }

      continue;
    }

    if (!Number.isSafeInteger(move.amount) || move.amount <= 0 || move.from === move.to) {
      errors.add(`amount ${move.name}`);
      continue;
    }

    for (const owner of [move.from, move.to]) {
      if (owner === null) {
        continue;
      }

      const key = JSON.stringify([owner, move.name]);
      const delta = owner === move.from ? -move.amount : move.amount;
      const amount = (balances.get(key) ?? 0) + delta;

      if (amount < 0 || !Number.isSafeInteger(amount)) {
        errors.add(`count ${owner}/${move.name}`);
      }

      if (amount === 0) {
        balances.delete(key);
      } else {
        balances.set(key, amount);
      }
    }
  }

  for (const item of batch.after.items) {
    if (!item.owner || owners.get(item.itemID) !== item.owner) {
      errors.add(`item ${item.itemID}`);
    }

    owners.delete(item.itemID);
  }

  for (const id of owners.keys()) {
    errors.add(`item ${id}`);
  }

  for (const count of batch.after.counts) {
    const key = JSON.stringify([count.owner, count.name]);

    if (balances.get(key) !== count.amount) {
      errors.add(`count ${count.owner}/${count.name}`);
    }

    balances.delete(key);
  }

  for (const key of balances.keys()) {
    const parts: unknown = JSON.parse(key);

    if (Array.isArray(parts)) {
      errors.add(`count ${parts.join('/')}`);
    }
  }

  return [...errors];
}
