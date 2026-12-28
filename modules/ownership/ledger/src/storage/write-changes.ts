import type { Tx } from '@vers/sqlite';
import type { State } from '../decisions/types';
import { queries } from './queries';

export function writeChanges(tx: Tx, before: State, after: State) {
  const all = tx.all;

  for (const [index, row] of after.avatars.entries()) {
    if (row.changeNumber !== before.avatars[index]?.changeNumber) {
      if (!Number.isSafeInteger(row.changeNumber)) {
        throw new RangeError('Unsafe change number');
      }

      all(
        queries
          .updateTable('ledger_avatars')
          .set({ change_number: row.changeNumber })
          .where('avatar_id', '=', row.id),
      );
    }
  }

  for (const [index, row] of after.items.entries()) {
    const previous = before.items[index];

    if (!previous) {
      all(
        queries
          .insertInto('ledger_items')
          .values({ id: row.item.id, item: JSON.stringify(row.item), owner: row.owner }),
      );
    } else if (previous.owner !== row.owner) {
      all(
        queries.updateTable('ledger_items').set({ owner: row.owner }).where('id', '=', row.item.id),
      );
    }
  }

  for (const [index, row] of after.holds.entries()) {
    const previous = before.holds[index];

    if (!previous) {
      all(
        queries.insertInto('ledger_holds').values({
          feature: row.feature,
          id: row.holdID,
          item_id: row.itemID,
          owner: row.owner.avatarID,
          terms: JSON.stringify(row.terms),
          ended_at_ms: row.endedAtMs,
        }),
      );
    } else if (previous.endedAtMs !== row.endedAtMs) {
      all(
        queries
          .updateTable('ledger_holds')
          .set({ ended_at_ms: row.endedAtMs })
          .where('feature', '=', row.feature)
          .where('id', '=', row.holdID),
      );
    }
  }

  for (const row of before.balances) {
    if (!after.balances.some((next) => next.owner === row.owner && next.name === row.name)) {
      all(
        queries
          .deleteFrom('ledger_balances')
          .where('owner', '=', row.owner)
          .where('name', '=', row.name),
      );
    }
  }

  for (const row of after.balances) {
    if (
      before.balances.some(
        (old) =>
          old.owner === row.owner &&
          old.name === row.name &&
          old.amount === row.amount &&
          old.grantID === row.grantID,
      )
    ) {
      continue;
    }

    const values = { amount: row.amount, grant_id: row.grantID };

    all(
      queries
        .insertInto('ledger_balances')
        .values({ owner: row.owner, name: row.name, ...values })
        .onConflict((conflict) => conflict.columns(['owner', 'name']).doUpdateSet(values)),
    );
  }

  for (const [index, row] of after.faucets.entries()) {
    if (row.amount === before.faucets[index]?.amount) {
      continue;
    }

    all(
      queries
        .insertInto('ledger_faucets')
        .values({ feature: row.feature, day: row.day, name: row.name, made: row.amount })
        .onConflict((conflict) =>
          conflict.columns(['feature', 'name', 'day']).doUpdateSet({ made: row.amount }),
        ),
    );
  }

  for (const row of after.batches.slice(before.batches.length)) {
    all(
      queries.insertInto('ledger_batches').values({
        feature: row.feature ?? '',
        key: row.key,
        moves: row.moves,
        consents: JSON.stringify(row.consents),
        moved: JSON.stringify(row.moved),
        done_at_ms: row.doneAtMs,
      }),
    );
  }
}
