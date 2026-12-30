import type { Migration } from '@vers/sqlite';

export const createSaveIdentity: Migration = {
  number: 1,
  name: 'save-identity',
  up(all) {
    all(
      `CREATE TABLE save_identity (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),
      account_id TEXT NOT NULL CHECK(length(account_id)>0),
      loot_root BLOB NOT NULL CHECK(length(loot_root)=32)) STRICT`,
      [],
    );
  },
};
