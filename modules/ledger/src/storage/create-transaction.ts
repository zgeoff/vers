import type { Tx } from '@vers/sqlite';
import { collectGear } from '../decisions/collect-gear';
import { findRight } from '../decisions/find-right';
import type { Context } from '../decisions/types';
import type { LedgerPorts, LedgerTransaction } from '../types';
import { queries } from './queries';
import { readRows } from './read-rows';
import { runBatch } from './run-batch';

export function createTransaction(tx: Tx, ports: LedgerPorts, context: Context) {
  const rows = readRows(tx, context.statNames);

  return {
    addAvatar(avatarID, economy) {
      tx.all(
        queries
          .insertInto('ledger_avatars')
          .values({ avatar_id: avatarID, economy, change_number: 0, ended_at_ms: null }),
      );
    },
    endAvatar(avatarID) {
      tx.all(
        queries
          .updateTable('ledger_avatars')
          .set({ ended_at_ms: context.nowMs })
          .where('avatar_id', '=', avatarID)
          .where('ended_at_ms', 'is', null),
      );
    },
    readAccount(avatarID) {
      const [avatar] = rows.avatars([avatarID]);

      if (!avatar) {
        throw new Error('Missing ledger account');
      }

      return {
        economy: avatar.economy,
        changeNumber: avatar.changeNumber,
        counts: rows
          .balances([avatarID])
          .map((row) => ({ name: row.name, amount: row.amount, grantID: row.grantID })),
      };
    },
    listGear(avatarID, afterID) {
      let query = queries.selectFrom('ledger_items').select('id').where('owner', '=', avatarID);

      if (afterID !== null) {
        query = query.where('id', '>', afterID);
      }

      const ids = tx.all(query.orderBy('id').limit(500)).map((row) => row.id);
      const holds = rows.holds('', [], ids);

      return collectGear({ items: rows.items(ids), holds }, avatarID, afterID);
    },
    readOwnedItems: (itemIDs) => rows.items([...itemIDs]),
    readRight(avatarID, itemID) {
      return findRight(
        {
          items: rows.items([itemID]),
          avatars: rows.avatars([avatarID]),
          holds: rows.holds('', [], [itemID]),
        },
        avatarID,
        itemID,
      );
    },
    submit(batch: unknown) {
      const answer = runBatch(tx, ports, context, { input: batch, keys: new Map() }).answer;

      if (answer.kind === 'unknown') {
        throw new Error('Unexpected mint outcome');
      }

      return answer;
    },
    readBatch(key) {
      const [batch] = rows.batches('', key);

      if (!batch) {
        return null;
      }

      const ids = batch.moved.flatMap((row) => (row.kind === 'item' ? [row.itemID] : []));

      const items = new Map(rows.items(ids).map((row) => [row.item.id, row.item]));

      return {
        items: ids.map((id) => {
          const item = items.get(id);

          if (!item) {
            throw new Error('Missing minted item');
          }

          return item;
        }),
        counts: batch.moved.flatMap((row) => (row.kind === 'count' ? [row.count] : [])),
      };
    },
  } satisfies LedgerTransaction;
}
