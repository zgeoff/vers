import { queries } from '../tables/queries';
import type { TestFileDeps } from './types';

export function seedPasswordHash(deps: TestFileDeps, userID: string, passwordHash: string): void {
  deps.file.run((tx) => {
    tx.all(
      queries
        .updateTable('accounts_users')
        .set({ password_hash: passwordHash })
        .where('id', '=', userID),
    );
  });
}
