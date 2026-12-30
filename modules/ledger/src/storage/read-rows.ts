import { receiptSchema, termsSchema } from '@vers/ledger-contract';
import type { Tx } from '@vers/sqlite';
import { parseItem } from '../decisions/parse-batch';
import type { Context, State } from '../decisions/types';
import { queries } from './queries';

export function readRows(tx: Tx, statNames: Context['statNames']) {
  const all = tx.all;

  return {
    avatars: (ids: Array<string>) =>
      chunks(ids)
        .flatMap((part) =>
          all(queries.selectFrom('ledger_avatars').selectAll().where('avatar_id', 'in', part)),
        )
        .map((row) => ({
          id: row.avatar_id,
          economy: row.economy,
          deleted: row.ended_at_ms !== null,
          changeNumber: row.change_number,
        })),
    balances: (ids: Array<string>) =>
      chunks(ids)
        .flatMap((part) =>
          all(
            queries
              .selectFrom('ledger_balances')
              .selectAll()
              .where('owner', 'in', part)
              .orderBy('name'),
          ),
        )
        .map((row) => ({
          owner: row.owner,
          amount: row.amount,
          name: row.name,
          grantID: row.grant_id,
        })),
    items: (ids: Array<string>) =>
      chunks(ids)
        .flatMap((part) =>
          all(queries.selectFrom('ledger_items').selectAll().where('id', 'in', part)),
        )
        .map((row) => ({
          item: parseItem(statNames, row.item),
          owner: row.owner,
        })),
    holds: (feature: string, ids: Array<string>, items: Array<string>): State['holds'] => {
      const query = queries.selectFrom('ledger_holds').selectAll();

      const listed = chunks(ids).flatMap((part) =>
        all(query.where('feature', '=', feature).where('id', 'in', part)),
      );

      const open = chunks(items).flatMap((part) =>
        all(query.where('item_id', 'in', part).where('ended_at_ms', 'is', null)),
      );

      const requested = new Set(ids);

      return [
        ...listed,
        ...open.filter((row) => row.feature !== feature || !requested.has(row.id)),
      ].map((row) => ({
        feature: row.feature,
        holdID: row.id,
        itemID: row.item_id,
        owner: { kind: 'avatar', avatarID: row.owner },
        terms: termsSchema.parse(JSON.parse(row.terms)),
        endedAtMs: row.ended_at_ms,
      }));
    },
    batches: (feature: string, key: string): State['batches'] =>
      all(
        queries
          .selectFrom('ledger_batches')
          .selectAll()
          .where('feature', '=', feature)
          .where('key', '=', key),
      ).map((row) => ({
        feature: feature || null,
        key,
        moves: row.moves,
        consents: [],
        moved: receiptSchema.parse(JSON.parse(row.moved)),
        doneAtMs: row.done_at_ms,
      })),
    faucets: (feature: string, day: number) =>
      all(
        queries
          .selectFrom('ledger_faucets')
          .selectAll()
          .where('feature', '=', feature)
          .where('day', '=', day),
      ).map((row) => ({ feature, day, name: row.name, amount: row.made })),
  };
}

function chunks(ids: Array<string>) {
  const unique = [...new Set(ids)];
  const parts: Array<Array<string>> = [];

  for (let start = 0; start < unique.length; start += 500) {
    parts.push(unique.slice(start, start + 500));
  }

  return parts;
}
