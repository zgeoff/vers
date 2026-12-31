import type { Migration } from '@vers/sqlite';

export const createAccounts: Migration = {
  number: 1,
  name: 'accounts-create',
  up(all) {
    all(
      `CREATE TABLE accounts_users (id TEXT NOT NULL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    password_hash TEXT, password_version INTEGER NOT NULL,
    password_reset_token TEXT, password_reset_token_expires_at_ms INTEGER,
    created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );

    all(
      `CREATE TABLE accounts_sessions (id TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES accounts_users (id) ON DELETE CASCADE,
    ip_address TEXT NOT NULL, verified INTEGER NOT NULL CHECK (verified IN (0, 1)),
    refresh_token TEXT, previous_refresh_token TEXT, rotation_grace_until_ms INTEGER,
    expires_at_ms INTEGER NOT NULL,
    created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL,
    CHECK (verified = 0 OR refresh_token IS NOT NULL)) STRICT`,
      [],
    );

    all('CREATE INDEX accounts_sessions_user ON accounts_sessions (user_id)', []);

    all(
      'CREATE UNIQUE INDEX accounts_sessions_one_verified ON accounts_sessions (user_id) WHERE verified = 1',
      [],
    );

    all(
      `CREATE TABLE accounts_verifications (id TEXT NOT NULL PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('2fa', '2fa-setup', 'change-email', 'onboarding')),
    target TEXT NOT NULL, secret TEXT NOT NULL, algorithm TEXT NOT NULL,
    digits INTEGER NOT NULL, period INTEGER NOT NULL, char_set TEXT NOT NULL,
    expires_at_ms INTEGER, last_verified_code TEXT, last_verified_at_ms INTEGER,
    created_at_ms INTEGER NOT NULL, UNIQUE (target, type)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE accounts_pending_transactions (id TEXT NOT NULL PRIMARY KEY,
    action TEXT NOT NULL, target TEXT NOT NULL, ip_address TEXT NOT NULL,
    session_id TEXT REFERENCES accounts_sessions (id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL,
    created_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );

    all(
      'CREATE INDEX accounts_pending_transactions_session ON accounts_pending_transactions (session_id)',
      [],
    );

    all(
      `CREATE TABLE accounts_step_up_grants (token_hash TEXT NOT NULL PRIMARY KEY,
    action TEXT NOT NULL, target TEXT NOT NULL,
    session_id TEXT REFERENCES accounts_sessions (id) ON DELETE CASCADE,
    expires_at_ms INTEGER NOT NULL, created_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );

    all('CREATE INDEX accounts_step_up_grants_session ON accounts_step_up_grants (session_id)', []);

    all(
      `CREATE TABLE accounts_emails (id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL, payload_json TEXT NOT NULL, failures INTEGER NOT NULL,
    due_at_ms INTEGER NOT NULL, created_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );
  },
};
