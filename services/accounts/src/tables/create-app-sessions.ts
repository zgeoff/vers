import type { Migration } from '@vers/sqlite';

// An account has one session in a browser and one in the desktop app. A code lasts a minute, so none
// is worth moving to the new table.
export const createAppSessions: Migration = {
  number: 3,
  name: 'accounts-create-app-sessions',
  up(all) {
    all(
      `ALTER TABLE accounts_sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'browser'
    CHECK (kind IN ('browser', 'app'))`,
      [],
    );

    all('DROP INDEX accounts_sessions_one_verified', []);

    all(
      'CREATE UNIQUE INDEX accounts_sessions_one_verified ON accounts_sessions (user_id, kind) WHERE verified = 1',
      [],
    );

    all('DROP TABLE accounts_app_codes', []);

    all(
      `CREATE TABLE accounts_app_codes (code_hash TEXT NOT NULL PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES accounts_sessions (id) ON DELETE CASCADE,
    app_session_id TEXT REFERENCES accounts_sessions (id) ON DELETE CASCADE,
    redirect_address TEXT NOT NULL, challenge TEXT NOT NULL,
    expires_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );

    all('CREATE INDEX accounts_app_codes_session ON accounts_app_codes (session_id)', []);
    all('CREATE INDEX accounts_app_codes_app_session ON accounts_app_codes (app_session_id)', []);
  },
};
