import type { SQLiteFile } from '@vers/sqlite';
import { createLedger } from '../create-ledger';
import { decideBatch } from '../decisions/decide-batch';
import { parseBatch } from '../decisions/parse-batch';
import type { Context, State } from '../decisions/types';
import { queries } from '../storage/queries';
import { writeChanges } from '../storage/write-changes';
import type { LedgerPorts } from '../types';

export async function checkStoredBatch(
  file: SQLiteFile,
  state: State,
  context: Context,
  input: unknown,
) {
  const expected = decideBatch(state, context, input);
  const parsed = parseBatch(context, input);
  let grant = 0;
  let position = 0;

  const ports: LedgerPorts = {
    createGrantID: () => context.grants[grant++] ?? '',
    readInUse: () => context.inUse,
    readCounted: (name) => context.content.find((row) => row.name === name) ?? null,
    makeCrafted: (request) => {
      const result = context.crafts.find((row) => row.index === request.craftKey[0])?.result;

      if (!result || result.kind === 'unknown') {
        throw new Error('Unexpected craft');
      }

      return result;
    },
    findAccountID: (id) => context.accounts.find((row) => row.avatarID === id)?.accountID ?? null,
    isSigned: (yes, text) =>
      Promise.resolve(
        context.signatures.some((row) => row.text === text && row.signature === yes.signature),
      ),
    readCraftKey: () => {
      const index =
        parsed?.moves.findIndex((move, offset) => offset >= position && move.kind === 'craft') ??
        -1;

      position = index + 1;

      const craft = context.crafts.find((row) => row.index === index);

      if (!craft || craft.result.kind === 'unknown') {
        return Promise.resolve({ kind: 'unknown' });
      }

      return Promise.resolve({ kind: 'key', key: new Uint8Array([index]) });
    },
  };

  const caller = context.caller;

  const ledger = createLedger(file, ports, {
    clock: { now: () => context.nowMs },
    statNames: context.statNames,
    limits: caller.kind === 'feature' ? { [caller.name]: caller.limits } : {},
    retired: caller.kind === 'feature' && caller.retired ? [caller.name] : [],
  });

  const answer =
    caller.kind === 'feature'
      ? await ledger.feature(caller.name).submit(input)
      : file.run((tx) => ledger.transaction(tx).submit(input));

  if (JSON.stringify(answer) !== JSON.stringify(expected.answer)) {
    throw new Error(
      `SQLite reply differs ${JSON.stringify({ answer, expected: expected.answer })}`,
    );
  }

  const next = expected.state;
  const read = file.read;

  checkRows(
    'avatars',
    read(queries.selectFrom('ledger_avatars').selectAll()),
    next.avatars.map((row) => ({
      avatar_id: row.id,
      economy: row.economy,
      change_number: row.changeNumber,
      ended_at_ms: row.deleted ? 1 : null,
    })),
  );

  checkRows(
    'items',
    read(queries.selectFrom('ledger_items').selectAll()),
    next.items.map((row) => ({
      id: row.item.id,
      item: JSON.stringify(row.item),
      owner: row.owner,
    })),
  );

  checkRows(
    'holds',
    read(queries.selectFrom('ledger_holds').selectAll()),
    next.holds.map((row) => ({
      feature: row.feature,
      id: row.holdID,
      item_id: row.itemID,
      owner: row.owner.avatarID,
      terms: JSON.stringify(row.terms),
      ended_at_ms: row.endedAtMs,
    })),
  );

  checkRows(
    'balances',
    read(queries.selectFrom('ledger_balances').selectAll()),
    next.balances.map((row) => ({
      owner: row.owner,
      name: row.name,
      amount: row.amount,
      grant_id: row.grantID,
    })),
  );

  checkRows(
    'faucets',
    read(queries.selectFrom('ledger_faucets').selectAll()),
    next.faucets.map((row) => ({
      feature: row.feature,
      name: row.name,
      day: row.day,
      made: row.amount,
    })),
  );

  checkRows(
    'batches',
    read(queries.selectFrom('ledger_batches').selectAll()),
    next.batches.map((row) => ({
      feature: row.feature ?? '',
      key: row.key,
      moves: row.moves,
      consents: JSON.stringify(row.consents),
      moved: JSON.stringify(row.moved),
      done_at_ms: row.doneAtMs,
    })),
  );

  return expected;
}

function checkRows(name: string, actual: ReadonlyArray<unknown>, expected: ReadonlyArray<unknown>) {
  if (encode(actual) !== encode(expected)) {
    throw new Error(
      `SQLite differs in ${name} ${encode(actual).slice(0, 250)} vs ${encode(expected).slice(0, 250)}`,
    );
  }
}

function encode(rows: ReadonlyArray<unknown>) {
  return rows
    .map((row) => JSON.stringify(row))
    .toSorted()
    .join('\n');
}

export function seedLedger(file: SQLiteFile, state: State) {
  file.run((tx) => {
    for (const row of state.avatars) {
      tx.all(
        queries.insertInto('ledger_avatars').values({
          avatar_id: row.id,
          economy: row.economy,
          change_number: row.changeNumber,
          ended_at_ms: row.deleted ? 1 : null,
        }),
      );
    }

    writeChanges(
      tx,
      { avatars: state.avatars, items: [], holds: [], balances: [], batches: [], faucets: [] },
      state,
    );
  });
}
