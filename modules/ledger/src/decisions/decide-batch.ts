import { stringifyCanonical } from '@vers/canonical-json';
import type { Item } from '@vers/item';
import { writeYes } from '@vers/ledger-contract';
import type { Count, LedgerAnswer, Moved, Refusal } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import { parseBatch } from './parse-batch';
import type { Context, State } from './types';

type Decision = NonNullable<ReturnType<typeof parseBatch>>['decisions'][number];

type Failure = Refusal | 'unknown' | null;

export function decideBatch(
  state: State,
  context: Context,
  input: unknown,
): { state: State; answer: LedgerAnswer } {
  const caller = context.caller;
  const nowMs = context.nowMs;
  const batch = parseBatch(context, input);

  if (!batch) {
    return { state, answer: { kind: 'refused', why: 'malformed' } };
  }

  const key = batch.key;
  const moves = batch.moves;
  const consents = batch.consents;
  const feature = caller.kind === 'play' ? null : caller.name;
  const canonical = stringifyCanonical(moves);
  const previous = state.batches.find((row) => row.feature === feature && row.key === key);

  if (previous) {
    return {
      state,
      answer:
        previous.moves === canonical
          ? { kind: 'done', moved: previous.moved }
          : { kind: 'refused', why: 'key-used' },
    };
  }

  for (const by of new Set(moves.map((move) => findSigner(move)))) {
    if (by === null) {
      continue;
    }

    const accountID = context.accounts.find((row) => row.avatarID === by)?.accountID;

    const valid = consents.some((yes) => {
      if (accountID === undefined || feature === null || yes.by !== by || yes.untilMs <= nowMs) {
        return false;
      }

      const text = writeYes({ accountID, by, feature, key, moves, untilMs: yes.untilMs });

      return context.signatures.some((row) => row.signature === yes.signature && row.text === text);
    });

    if (!valid) {
      return { state, answer: { kind: 'refused', why: 'no-consent' } };
    }
  }

  const items = state.items.map((row) => ({ ...row }));
  const startingBalances = state.balances.map((row) => ({ ...row }));
  const balances = [...startingBalances];
  const holds = state.holds.map((row) => ({ ...row }));
  const faucets = state.faucets.map((row) => ({ ...row }));
  const moved: Array<Moved> = [];

  const received = new Set<string>();

  const grants: Array<(typeof balances)[number]> = [];

  const checked = new Set<string>();

  const day = Math.floor(nowMs / 86_400_000);
  const findAvatar = (id: string) => state.avatars.find((row) => row.id === id && !row.deleted);

  const findOpen = (itemID: string) =>
    holds.find((row) => row.itemID === itemID && row.endedAtMs === null);

  const findCounted = (name: string) => context.content.find((row) => row.name === name);

  const checkPrice = (name: string): Failure => {
    const content = findCounted(name);

    if (!content) {
      return 'no-such-thing';
    }

    return content.trades ? null : 'cannot-trade';
  };

  const transferCount = (
    count: Count,
    from: string | null,
    to: string | null,
    mint = false,
  ): Failure => {
    const name = count.name;
    const content = findCounted(name);

    if (!content && to !== null) {
      return mint ? null : 'no-such-thing';
    }

    if (from !== null && to !== null && content?.trades !== true) {
      return 'cannot-trade';
    }

    const source = balances.find((row) => row.owner === from && row.name === name);
    const target = balances.find((row) => row.owner === to && row.name === name);
    const room = (content?.most ?? 0) - (target?.amount ?? 0);
    const amount = mint ? Math.min(room, count.amount) : count.amount;

    if (amount <= 0) {
      return null;
    }

    if (from !== null && (!source || source.amount < amount)) {
      return 'too-little';
    }

    if (to !== null && amount > room) {
      return 'too-much';
    }

    if (source) {
      source.amount -= amount;

      if (source.amount === 0) {
        balances.splice(balances.indexOf(source), 1);
      }
    }

    if (to !== null) {
      const balance = target ?? { owner: to, name, amount: 0, grantID: '' };

      if (!target) {
        balances.push(balance);
      }

      if (balance.amount === 0) {
        grants.push(balance);
      }

      balance.amount += amount;
    }

    moved.push({ kind: 'count', count: { name, amount }, from: toParty(from), to: toParty(to) });

    return null;
  };

  const charge = (
    count: Count,
    issuer: Extract<Context['caller'], { kind: 'feature' }>,
  ): Failure => {
    const limit = issuer.limits.find((row) => row.name === count.name)?.amount ?? 0;

    const spent = faucets.find(
      (row) => row.feature === issuer.name && row.name === count.name && row.day === day,
    );

    if (count.amount > limit - (spent?.amount ?? 0)) {
      return 'over-daily-limit';
    }

    if (spent) {
      spent.amount += count.amount;
    } else {
      faucets.push({ ...count, feature: issuer.name, day });
    }

    return null;
  };

  const mintItem = (item: Item, to: string): Failure => {
    if (items.some((row) => row.item.id === item.id)) {
      return 'id-used';
    }

    items.push({ item, owner: to });
    received.add(item.id);
    moved.push({ kind: 'item', itemID: item.id, from: null, to: toParty(to) });

    return null;
  };

  const transferItem = (row: (typeof items)[number], to: string | null) => {
    const from = row.owner;

    if (to !== null) {
      received.add(row.item.id);
    }

    moved.push({ kind: 'item', itemID: row.item.id, from: toParty(from), to: toParty(to) });

    row.owner = to;
  };

  const decideMove = (move: Decision, index: number): Failure =>
    match(move)
      .returnType<Failure>()
      .with({ kind: 'mint' }, (row) => {
        if (!findAvatar(row.to)) {
          return 'no-such-party';
        }

        for (const item of row.items) {
          const fault = mintItem(item, row.to);

          if (fault) {
            return fault;
          }
        }

        for (const count of row.counts) {
          const fault = transferCount(count, null, row.to, true);

          if (fault) {
            return fault;
          }
        }

        return null;
      })
      .with({ kind: 'give' }, { kind: 'burn' }, (row) => {
        const from = row.from.kind === 'avatar' ? findAvatar(row.from.avatarID) : null;
        const to = row.kind === 'give' ? findAvatar(row.to.avatarID) : null;

        if (from === undefined || to === undefined) {
          return 'no-such-party';
        }

        const owned: Array<(typeof items)[number]> = [];

        if (from) {
          for (const id of row.goods.items) {
            const entry = items.find(
              (candidate) => candidate.item.id === id && candidate.owner === from.id,
            );

            if (!entry) {
              return 'not-yours';
            }

            owned.push(entry);
          }
        }

        if (row.goods.items.some((id) => findOpen(id))) {
          return 'held';
        }

        if (from && to && from.id === to.id) {
          return 'already-theirs';
        }

        if (from && to && from.economy !== to.economy) {
          return 'other-economy';
        }

        for (const item of owned) {
          checked.add(item.item.id);

          transferItem(item, to?.id ?? null);
        }

        for (const count of row.goods.counts) {
          const fault = transferCount(count, from?.id ?? null, to?.id ?? null);

          if (fault) {
            return fault;
          }
        }

        if (!from) {
          for (const count of row.goods.counts) {
            const fault = charge(count, row.caller);

            if (fault) {
              return fault;
            }
          }
        }

        return null;
      })
      .with({ kind: 'craft' }, (row) => {
        if (!findAvatar(row.by)) {
          return 'no-such-party';
        }

        const owned = items.find((entry) => entry.item.id === row.itemID && entry.owner === row.by);

        if (!owned || received.has(row.itemID)) {
          return 'not-yours';
        }

        if (findOpen(row.itemID)) {
          return 'held';
        }

        checked.add(row.itemID);

        const result = context.crafts.find((entry) => entry.index === index)?.result;

        if (!result || result.kind === 'unknown') {
          return 'unknown';
        }

        if (result.kind === 'changed') {
          return 'craft-changed';
        }

        if (result.kind === 'does-not-fit') {
          return 'no-such-craft';
        }

        if (result.item.madeFrom.length !== 1 || result.item.madeFrom[0] !== row.itemID) {
          return 'malformed';
        }

        transferItem(owned, null);

        return mintItem(result.item, row.by);
      })
      .with({ kind: 'hold' }, (row) => {
        const owner = findAvatar(row.owner.avatarID);

        const buyers = row.terms.flatMap((term) =>
          term.to === 'anyone' ? [] : term.to.map((id) => findAvatar(id)),
        );

        if (!owner || buyers.includes(undefined)) {
          return 'no-such-party';
        }

        if (holds.some((entry) => entry.feature === feature && entry.holdID === row.holdID)) {
          return 'id-used';
        }

        if (!items.some((entry) => entry.item.id === row.itemID && entry.owner === owner.id)) {
          return 'not-yours';
        }

        if (findOpen(row.itemID)) {
          return 'held';
        }

        if (buyers.some((buyer) => buyer?.economy !== owner.economy)) {
          return 'other-economy';
        }

        for (const term of row.terms) {
          const fault = checkPrice(term.for.name);

          if (fault) {
            return fault;
          }
        }

        checked.add(row.itemID);

        holds.push({
          feature: row.caller.name,
          holdID: row.holdID,
          owner: row.owner,
          itemID: row.itemID,
          terms: row.terms,
          endedAtMs: null,
        });

        moved.push({ kind: 'held', itemID: row.itemID, holdID: row.holdID });

        return null;
      })
      .with({ kind: 'release' }, { kind: 'sell' }, (row) => {
        const buyer = row.kind === 'sell' ? findAvatar(row.to) : null;

        if (buyer === undefined) {
          return 'no-such-party';
        }

        const hold = holds.find(
          (entry) => entry.feature === feature && entry.holdID === row.holdID,
        );

        if (!hold) {
          return 'no-such-hold';
        }

        if (hold.endedAtMs !== null) {
          return 'hold-ended';
        }

        const seller = state.avatars.find((entry) => entry.id === hold.owner.avatarID);

        if (!seller) {
          return 'no-such-party';
        }

        const owned = items.find(
          (entry) => entry.item.id === hold.itemID && entry.owner === seller.id,
        );

        if (!owned) {
          return 'not-yours';
        }

        hold.endedAtMs = nowMs;

        if (row.kind === 'release') {
          moved.push({ kind: 'released', holdID: row.holdID, itemID: hold.itemID });

          return null;
        }

        if (!buyer) {
          return 'no-such-party';
        }

        if (buyer.id === seller.id) {
          return 'already-theirs';
        }

        if (
          row.itemID !== hold.itemID ||
          !hold.terms.some(
            (term) =>
              (term.to === 'anyone' || term.to.includes(row.to)) &&
              term.for.name === row.price.name &&
              term.for.amount === row.price.amount,
          )
        ) {
          return 'terms-differ';
        }

        if (buyer.economy !== seller.economy) {
          return 'other-economy';
        }

        transferItem(owned, buyer.id);

        return transferCount(row.price, buyer.id, seller.id);
      })
      .exhaustive();

  for (const [index, move] of batch.decisions.entries()) {
    const fault = decideMove(move, index);

    if (fault) {
      return {
        state,
        answer: fault === 'unknown' ? { kind: 'unknown' } : { kind: 'refused', why: fault },
      };
    }
  }

  const ends = context.inUse.flatMap((use) => (checked.has(use.itemID) ? [use.untilMs] : []));

  const untilMs = ends.reduce<number | null>(
    (last, end) => (last === null || end === null ? null : Math.max(last, end)),
    nowMs,
  );

  if (untilMs === null || untilMs > nowMs) {
    return { state, answer: { kind: 'in-use', untilMs } };
  }

  const used = new Set(state.balances.map((row) => row.grantID));

  for (const [index, balance] of grants.entries()) {
    const grantID = context.grants[index];

    if (grantID === undefined || grantID === '' || used.has(grantID)) {
      throw new Error('Missing fresh grant ID');
    }

    used.add(grantID);

    balance.grantID = grantID;
  }

  const changed = new Set<string>();

  for (const [index, row] of items.entries()) {
    const before = state.items[index]?.owner;

    if (before !== row.owner) {
      if (before !== undefined && before !== null) {
        changed.add(before);
      }

      if (row.owner !== null) {
        changed.add(row.owner);
      }
    }
  }

  for (const [index, row] of holds.entries()) {
    if ((row.endedAtMs === null) !== (state.holds[index]?.endedAtMs === null)) {
      changed.add(row.owner.avatarID);
    }
  }

  // Spent rows leave balances but their working copies still show the debit.
  for (const [index, row] of startingBalances.entries()) {
    if (row.amount !== state.balances[index]?.amount) {
      changed.add(row.owner);
    }
  }

  for (const row of grants) {
    if (row.amount > 0) {
      changed.add(row.owner);
    }
  }

  const avatars = state.avatars.map((row) =>
    changed.has(row.id)
      ? {
          id: row.id,
          economy: row.economy,
          deleted: row.deleted,
          changeNumber: row.changeNumber + 1,
        }
      : row,
  );

  const batches = [
    ...state.batches,
    { feature, key, moves: canonical, consents, moved, doneAtMs: nowMs },
  ];

  return {
    state: { avatars, items, holds, balances, faucets, batches },
    answer: { kind: 'done', moved },
  };
}

type Move = NonNullable<ReturnType<typeof parseBatch>>['moves'][number];

export function findSigner(move: Move) {
  return match(move)
    .with({ kind: 'burn' }, (row) => row.from.avatarID)
    .with({ kind: 'give' }, (row) => (row.from.kind === 'avatar' ? row.from.avatarID : null))
    .with({ kind: 'hold' }, (row) => row.owner.avatarID)
    .with({ kind: 'sell' }, (row) => row.to)
    .with({ kind: 'craft' }, (row) => row.by)
    .with({ kind: 'release' }, { kind: 'mint' }, () => null)
    .exhaustive();
}

function toParty(id: string | null) {
  return id === null ? null : { kind: 'avatar' as const, avatarID: id };
}
