import { stringifyCanonical } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import type { Moved, Party } from '@vers/ledger-contract';
import * as fc from 'fast-check';
import { decideBatch } from '../../../modules/ownership/ledger/src/decisions/decide-batch';
import type { Context, State } from '../../../modules/ownership/ledger/src/decisions/types';

const operation = fc.record({
  item: fc.nat(),
  hold: fc.nat(),
  action: fc.integer({ min: 0, max: 11 }),
  market: fc.boolean(),
  ownListing: fc.integer({ min: 0, max: 4 }),
  solo: fc.integer({ min: 0, max: 7 }),
  duplicate: fc.boolean(),
  consent: fc.tuple(fc.nat(4), fc.nat(4), fc.nat(4)),
  worn: fc.nat(5),
});

export function checkLedger(
  run: typeof decideBatch = decideBatch,
  seeds: ReadonlyArray<number> = Array.from({ length: 100 }, (_, index) => index + 1),
) {
  let completed = 0;
  let sales = 0;
  let batches = 0;
  const sequence = fc.array(operation, { minLength: 100, maxLength: 100 });

  const property = fc.property(sequence, (steps) => {
    const result = runSequence(steps, run);

    batches += result.batches;
    completed += result.completed;
    sales += result.sales;
  });

  for (const seed of seeds) {
    fc.assert(property, { seed, numRuns: 1, endOnFailure: run !== decideBatch });
  }

  return { batches, completed, sales };
}

function runSequence(
  steps: ReadonlyArray<typeof operation extends fc.Arbitrary<infer Draw> ? Draw : never>,
  run: typeof decideBatch,
) {
  let state: State = {
    avatars: ['ada', 'bo', 'solo'].map((id) => ({
      id,
      economy: id === 'solo' ? 'own:solo' : 'trade',
      deleted: false,
      changeNumber: 0,
    })),
    balances: [],
    holds: [],
    items: [],
    batches: [],
    faucets: [],
  };

  let completed = 0;
  let sales = 0;
  let batches = 0;

  for (const [step, draw] of steps.entries()) {
    const key = String(step);
    const nowMs = 86_400_000 + step - 50;
    const live = state.items.filter((row) => row.owner !== null);
    const chosen = live[draw.item % live.length];
    const held = state.holds.filter((row) => row.endedAtMs === null);
    const listing = held[draw.hold % held.length];
    const action = step < 2 ? 0 : draw.action;
    const sale = action === 4 || action === 5 || action === 6;
    const fallback = () => (draw.market ? 'market' : 'shop');
    const feature = sale && listing && draw.ownListing ? listing.feature : fallback();
    const itemID = sale ? (listing?.itemID ?? 'none') : (chosen?.item.id ?? 'none');
    const owner = sale ? (listing?.owner.avatarID ?? 'ada') : (chosen?.owner ?? 'ada');
    const from = { kind: 'avatar', avatarID: owner };
    const other = owner === 'ada' ? 'bo' : 'ada';

    const to = {
      kind: 'avatar',
      avatarID: draw.solo === 0 ? 'solo' : other,
    };

    const price = action === 5 ? 4 : 3;
    const gold = { name: 'gold', amount: price };
    const gift = { kind: 'give', from, to, goods: { items: [itemID], counts: [] } };
    const counts = [gold, { name: 'claw', amount: 1 }];
    const refund = { kind: 'give', from, to, goods: { items: [], counts } };

    const sell = {
      kind: 'sell',
      itemID,
      holdID: listing?.holdID ?? 'missing',
      to: to.avatarID,
      price: gold,
    };

    const mint = action === 0 || action === 1;

    const item = {
      id: action === 1 && draw.duplicate ? itemID : key,
      base: 'steel',
      class: 'weapon',
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const choices: ReadonlyArray<ReadonlyArray<Json>> = [
      [],
      [],
      [gift],
      [
        {
          kind: 'hold',
          owner: from,
          holdID: key,
          itemID,
          terms: [{ kind: 'sell', to: 'anyone', for: gold }],
        },
      ],
      [sell, refund, { ...gift, from: to, to: from }],
      [sell],
      [{ kind: 'release', holdID: sell.holdID }],
      [{ ...refund, from: { kind: 'faucet', reason: 'reward' } }],
      [refund],
      [{ kind: 'burn', from, goods: { items: [], counts: [{ name: 'mark', amount: 1 }] } }],
      [{ ...refund, goods: { items: [], counts: [{ name: 'mark', amount: 1 }] } }],
      [{ kind: 'burn', from, goods: gift.goods }],
    ];

    const recipient = ['ada', 'bo'][step] ?? to.avatarID;
    const drops = [...counts, { name: 'mark', amount: 1 }];

    const moves = mint
      ? [
          {
            kind: 'mint',
            to: recipient,
            items: [item],
            counts: drops,
          },
        ]
      : (choices[action] ?? []);

    const signed = new Set(['ada', 'bo', 'solo'].filter((_, index) => draw.consent[index] !== 0));

    const untilMs = nowMs + 1;
    const consents = [...signed].map((by) => ({ by, signature: by, untilMs }));

    const signatures = [...signed].map((by) => ({
      signature: by,
      text: stringifyCanonical({ by, feature, key, moves, untilMs }),
    }));

    const most = step < 70 ? 20 : 8;
    const worn = draw.worn === 0 && !sale ? itemID : '';

    const context: Context = {
      statNames: [],
      nowMs,
      caller: mint
        ? { kind: 'play' }
        : {
            kind: 'feature',
            name: feature,
            retired: false,
            limits: [
              { name: 'gold', amount: 12 },
              { name: 'claw', amount: 5 },
            ],
          },
      content: ['gold', 'claw', 'mark'].map((name) => ({
        name,
        title: name,
        trades: name !== 'mark',
        most,
      })),
      signatures,
      grants: Array.from({ length: 8 }, (_, index) => `${key}-${index}`),
      inUse: [{ itemID: worn, untilMs }],
      crafts: [],
    };

    const batch = mint ? { key, moves } : { key, moves, consents };
    const before = JSON.stringify(state);

    batches++;

    const result = run(state, context, batch);

    if (before !== JSON.stringify(state)) {
      throw new Error('Changed input');
    }

    if (result.answer.kind !== 'done') {
      if (before !== JSON.stringify(result.state)) {
        throw new Error('Changed on failure');
      }

      continue;
    }

    const issuance = mint ? drops : [];

    if (action === 7) {
      issuance.push(...counts);
    }

    const credits = result.answer.moved.filter((row) => row.kind === 'count' && row.from === null);
    const expected = [];
    const faucets = state.faucets.map((row) => ({ ...row }));

    for (const count of issuance) {
      const balance = state.balances.find(
        (row) => row.owner === recipient && row.name === count.name,
      );

      const amount = mint ? Math.min(count.amount, most - (balance?.amount ?? 0)) : count.amount;

      if (amount > 0) {
        expected.push({
          kind: 'count',
          count: { name: count.name, amount },
          from: null,
          to: { kind: 'avatar', avatarID: recipient },
        });
      }

      if (!mint) {
        const day = step < 50 ? 0 : 1;

        const prior = faucets.find(
          (row) => row.name === count.name && row.feature === feature && row.day === day,
        );

        const total = (prior?.amount ?? 0) + count.amount;

        if (total > (count.name === 'gold' ? 12 : 5)) {
          throw new Error('Daily allowance exceeded');
        }

        if (prior) {
          prior.amount = total;
        } else {
          faucets.push({ ...count, feature, day });
        }
      }
    }

    if (JSON.stringify(faucets) !== JSON.stringify(result.state.faucets)) {
      throw new Error('Faucet mismatch');
    }

    if (JSON.stringify(expected) !== JSON.stringify(credits)) {
      throw new Error('Issuance mismatch');
    }

    checkChanges(state, result.state, result.answer.moved, {
      signed,
      feature,
      most,
      price,
      mint,
      worn,
    });

    const repeat = run(result.state, { ...context, nowMs: untilMs, signatures: [] }, batch);

    if (
      repeat.state !== result.state ||
      JSON.stringify(repeat.answer) !== JSON.stringify(result.answer)
    ) {
      throw new Error('Repeat mismatch');
    }

    state = result.state;
    completed++;

    if (action === 4) {
      sales++;
    }
  }

  return { batches, completed, sales };
}

interface Request {
  signed: Set<string>;
  feature: string;
  most: number;
  price: number;
  mint: boolean;
  worn: string;
}

function checkChanges(before: State, after: State, moved: ReadonlyArray<Moved>, request: Request) {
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
