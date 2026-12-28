import { oc } from '@orpc/contract';
import type { Ask, LedgerAnswer } from '@vers/ledger-contract';
import { z } from 'zod';

const id = z.string().min(1);
const party = z.strictObject({ kind: z.literal('avatar'), avatarID: id });
const count = z.strictObject({ name: id, amount: z.int().positive().max(1_000_000_000_000) });
const transfer = { from: party.nullable(), to: party.nullable() };

const moved = z.union([
  z.strictObject({ kind: z.literal('item'), itemID: id, ...transfer }),
  z.strictObject({ kind: z.literal('count'), count, ...transfer }),
  z.strictObject({ kind: z.enum(['held', 'released']), itemID: id, holdID: id }),
]);

const done = z.strictObject({ kind: z.literal('done'), moved: z.array(moved) });

const refusal = z.enum([
  'already-theirs',
  'cannot-trade',
  'craft-changed',
  'held',
  'hold-ended',
  'id-used',
  'key-used',
  'lent',
  'malformed',
  'no-consent',
  'no-such-craft',
  'no-such-hold',
  'no-such-party',
  'no-such-thing',
  'not-yours',
  'other-economy',
  'over-daily-limit',
  'terms-differ',
  'too-little',
  'too-much',
]);

const answer = z.union([
  done,
  z.strictObject({ kind: z.literal('refused'), why: refusal }),
  z.strictObject({ kind: z.literal('in-use'), untilMs: z.int().nonnegative() }),
]);

const consent = z.strictObject({ by: id, signature: id, untilMs: z.int().nonnegative() });
const gold = count.extend({ name: z.literal('gold') });

const burn = z.strictObject({
  kind: z.literal('burn'),
  from: party,
  goods: z.strictObject({ items: z.tuple([id]), counts: z.tuple([]) }),
});

const give = z.strictObject({
  kind: z.literal('give'),
  from: z.strictObject({ kind: z.literal('faucet'), reason: id }),
  to: party,
  goods: z.strictObject({ items: z.tuple([]), counts: z.tuple([gold]) }),
});

const ask = z.strictObject({ key: id, moves: z.tuple([burn, give]) });

const result = z.union([
  answer,
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.literal('needs-yes'), ask }),
  z.strictObject({ kind: z.literal('not-wanted') }),
]);

type Sale = LedgerAnswer | { kind: 'needs-yes'; ask: Ask } | { kind: 'not-wanted' };

const sale: z.ZodType<z.output<typeof result>, Sale> = result;
const offer = z.strictObject({ itemID: id, base: id, price: z.int().positive() });

export const contract = {
  listOffers: oc
    .input(z.strictObject({ afterID: id.nullable() }))
    .output(z.strictObject({ offers: z.array(offer), nextID: id.nullable() })),
  sell: oc.input(z.strictObject({ itemID: id, yes: consent.nullable() })).output(sale),
};
