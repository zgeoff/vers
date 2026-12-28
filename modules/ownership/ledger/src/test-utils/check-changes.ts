import type { Count, Moved, Party, Term } from '@vers/ledger-contract';

interface Snapshot {
  items: ReadonlyArray<{ item: { id: string }; owner: string | null }>;
  balances: ReadonlyArray<Count & { owner: string }>;
  holds: ReadonlyArray<{
    feature: string;
    holdID: string;
    itemID: string;
    owner: { avatarID: string };
    terms: ReadonlyArray<Term>;
    endedAtMs: number | null;
  }>;
}

interface Request {
  signed: Set<string>;
  feature: string;
  most: number;
  price: number;
  mint: boolean;
  worn: string;
}

export function checkChanges(
  before: Snapshot,
  after: Snapshot,
  moved: ReadonlyArray<Moved>,
  request: Request,
) {
  const owners = new Map(before.items.map((row) => [row.item.id, row.owner]));
  const balances = new Map(before.balances.map((row) => [`${row.owner}/${row.name}`, row.amount]));

  const open = new Map(
    before.holds.filter((row) => row.endedAtMs === null).map((row) => [row.itemID, row.holdID]),
  );

  for (const [index, row] of moved.entries()) {
    if (row.kind === 'held') {
      const owner = owners.get(row.itemID);

      if (
        owner === undefined ||
        owner === null ||
        !request.signed.has(owner) ||
        open.has(row.itemID) ||
        request.worn === row.itemID
      ) {
        throw new Error('Invalid hold');
      }

      open.set(row.itemID, row.holdID);
    } else if (row.kind === 'released') {
      if (open.get(row.itemID) !== row.holdID) {
        throw new Error('Wrong release');
      }

      open.delete(row.itemID);
    } else if (row.kind === 'item') {
      const from = getID(row.from);
      const to = getID(row.to);

      if (from === null) {
        if (!request.mint || owners.has(row.itemID)) {
          throw new Error('Duplicate or unsolicited mint');
        }

        owners.set(row.itemID, to);
        continue;
      }

      if (owners.get(row.itemID) !== from || request.worn === row.itemID) {
        throw new Error('Invalid owner or worn');
      }

      if (open.has(row.itemID)) {
        const hold = before.holds.find(
          (entry) => entry.itemID === row.itemID && entry.endedAtMs === null,
        );

        const payment = moved[index + 1];

        if (
          !hold ||
          hold.feature !== request.feature ||
          to === null ||
          !hold.terms.some(
            (term) =>
              term.kind === 'sell' &&
              term.for.amount === request.price &&
              term.for.name === 'gold' &&
              (term.to === 'anyone' || term.to.includes(to)),
          ) ||
          payment?.kind !== 'count' ||
          getID(payment.from) !== to ||
          getID(payment.to) !== from ||
          payment.count.amount !== request.price ||
          payment.count.name !== 'gold'
        ) {
          throw new Error('Wrong settlement');
        }

        open.delete(row.itemID);
      } else if (!request.signed.has(from)) {
        throw new Error('Unsigned item');
      }

      owners.set(row.itemID, to);
    } else if (row.kind === 'count') {
      if (!Number.isSafeInteger(row.count.amount) || row.count.amount <= 0) {
        throw new Error('Invalid moved count');
      }

      const from = getID(row.from);
      const to = getID(row.to);

      if (from !== null && to !== null && row.count.name === 'mark') {
        throw new Error('Mark transferred');
      }

      if (from !== null) {
        if (!request.signed.has(from)) {
          throw new Error('Unsigned debit');
        }

        const key = `${from}/${row.count.name}`;
        const left = (balances.get(key) ?? 0) - row.count.amount;

        if (left < 0) {
          throw new Error('Negative balance');
        }

        if (left === 0) {
          balances.delete(key);
        } else {
          balances.set(key, left);
        }
      }

      if (to !== null) {
        const key = `${to}/${row.count.name}`;
        const amount = (balances.get(key) ?? 0) + row.count.amount;

        if (amount > request.most) {
          throw new Error('Over cap');
        }

        balances.set(key, amount);
      }
    }

    if (
      (row.kind === 'count' || row.kind === 'item') &&
      row.from &&
      row.to &&
      [getID(row.from), getID(row.to)].includes('solo')
    ) {
      throw new Error('Economy crossed');
    }
  }

  for (const row of after.items) {
    if (owners.get(row.item.id) !== row.owner || !owners.delete(row.item.id)) {
      throw new Error('Ownership mismatch');
    }
  }

  for (const row of after.balances) {
    const key = `${row.owner}/${row.name}`;

    if (balances.get(key) !== row.amount || !balances.delete(key)) {
      throw new Error('Balance mismatch');
    }
  }

  for (const row of after.holds) {
    if (
      row.endedAtMs === null &&
      (open.get(row.itemID) !== row.holdID ||
        !open.delete(row.itemID) ||
        !after.items.some(
          (entry) => entry.item.id === row.itemID && entry.owner === row.owner.avatarID,
        ))
    ) {
      throw new Error('Hold mismatch');
    }
  }

  if (owners.size + balances.size + open.size) {
    throw new Error('Missing rows');
  }
}

function getID(party: Party | null) {
  if (party?.kind === 'purse') {
    throw new Error('Unsupported party');
  }

  return party?.avatarID ?? null;
}
