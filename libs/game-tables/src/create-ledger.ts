import type { Migration } from '@vers/sqlite';

export const createLedger: Migration = {
  number: 1,
  name: 'ledger-create',
  up(all) {
    all(
      `CREATE TABLE ledger_avatars (avatar_id TEXT PRIMARY KEY, economy TEXT NOT NULL,
  change_number INTEGER NOT NULL, ended_at_ms INTEGER) STRICT`,
      [],
    );

    all(
      `CREATE TABLE ledger_items (id TEXT PRIMARY KEY, item TEXT NOT NULL,
  owner TEXT) STRICT`,
      [],
    );

    all(
      `CREATE TABLE ledger_balances (owner TEXT NOT NULL, name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount BETWEEN 0 AND 1000000000000),
  grant_id TEXT NOT NULL, PRIMARY KEY (owner, name)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE ledger_holds (feature TEXT NOT NULL, id TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES ledger_items (id), owner TEXT NOT NULL, terms TEXT NOT NULL,
  ended_at_ms INTEGER, PRIMARY KEY (feature, id)) STRICT`,
      [],
    );

    all(
      `CREATE UNIQUE INDEX ledger_holds_open ON ledger_holds (item_id) WHERE ended_at_ms IS NULL`,
      [],
    );

    all(
      `CREATE TABLE ledger_batches (feature TEXT NOT NULL, key TEXT NOT NULL, moves TEXT NOT NULL,
  consents TEXT NOT NULL, moved TEXT NOT NULL, done_at_ms INTEGER NOT NULL,
  PRIMARY KEY (feature, key)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE ledger_faucets (feature TEXT NOT NULL, name TEXT NOT NULL,
  day INTEGER NOT NULL, made INTEGER NOT NULL, PRIMARY KEY (feature, name, day)) STRICT`,
      [],
    );

    all(`CREATE INDEX ledger_inventory ON ledger_items(owner,id)`, []);
    all(`CREATE INDEX ledger_listings ON ledger_holds(feature,id) WHERE ended_at_ms IS NULL`, []);
  },
};
