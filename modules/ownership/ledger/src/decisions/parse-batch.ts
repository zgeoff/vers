import { z } from 'zod';
import type { Context } from './types';

const name = z
  .string()
  .min(1)
  .regex(/^[^\uD800-\uDFFF]+$/u);

const party = z.strictObject({ kind: z.literal('avatar'), avatarID: name });
const count = z.strictObject({ name, amount: z.int().min(1).max(1_000_000_000_000) });

const counts = z
  .array(count)
  .refine((rows) => new Set(rows.map((row) => row.name)).size === rows.length);

const goods = z
  .strictObject({ items: z.array(name).refine((ids) => new Set(ids).size === ids.length), counts })
  .refine((row) => row.items.length + row.counts.length > 0);

const term = z.strictObject({
  kind: z.literal('sell'),
  to: z.union([z.literal('anyone'), z.array(name).min(1).max(100)]),
  for: count,
});

const faucet = z.strictObject({ kind: z.literal('faucet'), reason: name.max(200) });

export const termsSchema = z.array(term).max(10);

const moved = z.union([
  z.strictObject({
    kind: z.literal('item'),
    itemID: name,
    from: party.nullable(),
    to: party.nullable(),
  }),
  z.strictObject({
    kind: z.literal('count'),
    count,
    from: party.nullable(),
    to: party.nullable(),
  }),
  z.strictObject({ kind: z.literal('held'), itemID: name, holdID: name }),
  z.strictObject({ kind: z.literal('released'), holdID: name, itemID: name }),
]);

export const receiptSchema = z.array(moved);

const move = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('burn'), from: party, goods }),
  z.strictObject({
    kind: z.literal('give'),
    from: z.union([party, faucet]),
    to: party,
    goods,
  }),
  z.strictObject({ kind: z.literal('craft'), by: name, itemID: name, craft: name, revision: name }),
  z.strictObject({
    kind: z.literal('hold'),
    owner: party,
    holdID: name,
    itemID: name,
    terms: termsSchema,
  }),
  z.strictObject({ kind: z.literal('sell'), holdID: name, to: name, itemID: name, price: count }),
  z.strictObject({ kind: z.literal('release'), holdID: name }),
]);

const consent = z.strictObject({ by: name, signature: name, untilMs: z.int().nonnegative() });

export const recordedMoves = z.array(move).min(1).max(100);

const featureBatch = z.strictObject({
  key: name,
  moves: recordedMoves,
  consents: z.array(consent),
});

const mintBatch = buildMintSchema(name);

type KnownBatch = z.infer<ReturnType<typeof buildMintSchema<Context['statNames'][number]>>>;

export function parseBatch(context: Context, input: unknown) {
  const caller = context.caller;

  if (caller.kind === 'play') {
    const parsed = mintBatch.safeParse(input);

    if (!parsed.success || !hasOnlyJSONFields(input) || !hasKnownStats(parsed.data, context)) {
      return null;
    }

    const checked: KnownBatch = parsed.data;

    return {
      key: checked.key,
      consents: [],
      moves: checked.moves,
      decisions: checked.moves,
    };
  }

  const parsed = featureBatch.safeParse(input);

  if (
    !parsed.success ||
    !hasOnlyJSONFields(input) ||
    parsed.data.moves.some(
      (row) =>
        (caller.retired && row.kind !== 'release') ||
        (row.kind === 'give' && row.from.kind === 'faucet' && row.goods.items.length > 0),
    )
  ) {
    return null;
  }

  return {
    ...parsed.data,
    decisions: parsed.data.moves.map((row) => bindCaller(row, caller)),
  };
}

function buildMintSchema<T extends string>(stat: z.ZodType<T>) {
  const item = buildItemSchema(stat);
  const mint = z.strictObject({ kind: z.literal('mint'), to: name, items: z.array(item), counts });

  return z.strictObject({
    key: name,
    moves: z.array(mint).max(100),
  });
}

function buildItemSchema<T extends string>(stat: z.ZodType<T>) {
  const line = z.strictObject({
    stat,
    amount: z.int(),
  });

  const affix = z.strictObject({ affix: name, roll: z.int().min(0).max(999), line });

  return z.strictObject({
    id: name,
    base: name,
    class: name,
    baseLines: z.array(line),
    madeFrom: z.array(name),
    affixes: z.array(affix),
  });
}

export function parseItem(statNames: Context['statNames'], text: string) {
  const schema = buildItemSchema(z.enum(statNames));

  return schema.parse(JSON.parse(text));
}

function hasOnlyJSONFields(input: unknown): boolean {
  if (input === null || typeof input !== 'object') {
    return true;
  }

  const keys = Object.keys(input);
  const array = Array.isArray(input);

  if (Reflect.ownKeys(input).length !== keys.length + Number(array)) {
    return false;
  }

  if (array && (keys.length !== input.length || keys.some((key, index) => key !== String(index)))) {
    return false;
  }

  return keys.every((key) => {
    const field = Object.getOwnPropertyDescriptor(input, key);

    return field !== undefined && 'value' in field && hasOnlyJSONFields(field.value);
  });
}

function hasKnownStats(
  batch: z.infer<typeof mintBatch>,
  context: Pick<Context, 'statNames'>,
): batch is KnownBatch {
  const names = new Set<string>(context.statNames);

  return batch.moves.every((moveRow) =>
    moveRow.items.every(
      (entry) =>
        entry.baseLines.every((row) => names.has(row.stat)) &&
        entry.affixes.every((row) => names.has(row.line.stat)),
    ),
  );
}

function bindCaller(
  row: z.infer<typeof move>,
  caller: Extract<Context['caller'], { kind: 'feature' }>,
) {
  return { ...row, caller };
}
