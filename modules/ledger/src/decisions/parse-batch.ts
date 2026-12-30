import { batchSchema, nameSchema } from '@vers/ledger-contract';
import type { Move } from '@vers/ledger-contract';
import type { z } from 'zod';
import type { MintBatch } from '../types';
import { buildMintBatchSchema } from './build-mint-batch-schema';
import type { Context } from './types';

const mintBatch = buildMintBatchSchema(nameSchema);

export function parseBatch(context: Context, input: unknown) {
  const caller = context.caller;

  if (caller.kind === 'play') {
    const parsed = mintBatch.safeParse(input);

    if (!parsed.success || !hasOnlyJSONFields(input) || !hasKnownStats(parsed.data, context)) {
      return null;
    }

    const checked: MintBatch = parsed.data;

    return {
      key: checked.key,
      consents: [],
      moves: checked.moves,
      decisions: checked.moves,
    };
  }

  const parsed = batchSchema.safeParse(input);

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
): batch is MintBatch {
  const names = new Set<string>(context.statNames);

  return batch.moves.every((moveRow) =>
    moveRow.items.every(
      (entry) =>
        entry.baseLines.every((row) => names.has(row.stat)) &&
        entry.affixes.every((row) => names.has(row.line.stat)),
    ),
  );
}

function bindCaller(row: Move, caller: Extract<Context['caller'], { kind: 'feature' }>) {
  return { ...row, caller };
}
