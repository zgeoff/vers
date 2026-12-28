import { NoReplyError, unbuilt } from '@vers/caller';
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

const completion = z.union([
  z.strictObject({ kind: z.literal('completed'), receipt: done }),
  z.strictObject({ kind: z.literal('absent') }),
]);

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

const account = z.strictObject({
  economy: id,
  changeNumber: z.int().nonnegative(),
  counts: z.array(count.extend({ grantID: id })),
});

const term = z.strictObject({
  kind: z.literal('sell'),
  to: z.union([z.literal('anyone'), z.array(id)]),
  for: count,
});

const hold = z.strictObject({
  economy: id,
  holdID: id,
  owner: party,
  itemID: id,
  terms: z.array(term),
  lentTo: z.null(),
  endedAtMs: z.int().nullable(),
});

type Send = (args: ReadonlyArray<unknown>) => Promise<unknown>;

export function createLedgerClient<Stat extends string>(send: Send, names: ReadonlyArray<Stat>) {
  const item = buildItemReplies(names).item;

  return (feature: string) => ({
    submit: (batch: unknown) => requestAnswer(send, [feature, 'submit', batch], answer),
    readItems: (ids: ReadonlyArray<string>) =>
      requestRows(send, [feature, 'readItems', ids], z.array(item)),
    listHolds: (after: string | null) =>
      requestRows(send, [feature, 'listHolds', after], z.array(hold)),
    readHold: (key: string) => requestRows(send, [feature, 'readHold', key], hold.nullable()),
    readPurse: unbuilt,
  });
}

export function createAvatarClient<Stat extends string>(send: Send, names: ReadonlyArray<Stat>) {
  const gear = buildItemReplies(names).gear;

  return (avatarID: string) => ({
    readAccount: () => requestRows(send, [avatarID, 'readAccount'], account),
    listGear: (after: string | null) =>
      requestRows(send, [avatarID, 'listGear', after], z.array(gear)),
  });
}

export function createCompletionReader(send: Send) {
  return (feature: string, avatarID: string, key: string) =>
    requestAnswer(send, [feature, avatarID, key], completion);
}

function buildItemReplies<Stat extends string>(names: ReadonlyArray<Stat>) {
  const line = z.strictObject({ stat: z.enum(names), amount: z.int() });
  const affix = z.strictObject({ affix: id, roll: z.int().min(0).max(999), line });

  const item = z.strictObject({
    id,
    base: id,
    class: id,
    baseLines: z.array(line),
    affixes: z.array(affix),
    madeFrom: z.array(id),
  });

  const gear = z.union([
    z.strictObject({ kind: z.literal('free'), item }),
    z.strictObject({ kind: z.literal('held'), item, feature: id, holdID: id, lentTo: z.null() }),
  ]);

  return { item, gear };
}

async function requestAnswer<T>(send: Send, args: ReadonlyArray<unknown>, schema: z.ZodType<T>) {
  const body = await send(args);

  const parsed = schema.safeParse(body);

  return parsed.success ? parsed.data : { kind: 'unknown' as const };
}

async function requestRows<T>(send: Send, args: ReadonlyArray<unknown>, schema: z.ZodType<T>) {
  const body = await send(args);

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    throw new NoReplyError('Ledger read unavailable');
  }

  return parsed.data;
}
