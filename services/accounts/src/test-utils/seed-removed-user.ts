import { queries } from '../tables/queries';
import type { TestFileDeps } from './types';

export function seedRemovedUser(deps: TestFileDeps, id: string): void {
  deps.file.run((tx) => {
    tx.all(queries.deleteFrom('accounts_users').where('id', '=', id));
  });
}
