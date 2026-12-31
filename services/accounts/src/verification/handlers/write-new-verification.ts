import type { Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import type { AccountsTables } from '../../tables/accounts.generated';
import { queries } from '../../tables/queries';

export function writeNewVerification(
  tx: Tx,
  row: Readonly<AccountsTables['accounts_verifications']>,
): AccountsTables['accounts_verifications'] {
  const { id, target, type, ...settings } = row;

  const [stored] = tx.all(
    queries
      .insertInto('accounts_verifications')
      .values({ id, target, type, ...settings })
      .onConflict((oc) => oc.columns(['target', 'type']).doUpdateSet(settings))
      .returningAll(),
  );

  invariant(stored, 'an upsert returns its row');

  return stored;
}
