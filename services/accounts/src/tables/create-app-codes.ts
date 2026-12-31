import type { Migration } from '@vers/sqlite';

export const createAppCodes: Migration = {
  number: 2,
  name: 'accounts-create-app-codes',
  up(all) {
    all(
      `CREATE TABLE accounts_app_codes (code_hash TEXT NOT NULL PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES accounts_sessions (id) ON DELETE CASCADE,
    redirect_address TEXT NOT NULL, challenge TEXT NOT NULL,
    swapped INTEGER NOT NULL CHECK (swapped IN (0, 1)),
    expires_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );

    all('CREATE INDEX accounts_app_codes_session ON accounts_app_codes (session_id)', []);
    all('CREATE INDEX accounts_sessions_refresh ON accounts_sessions (refresh_token)', []);

    all(
      'CREATE INDEX accounts_sessions_previous_refresh ON accounts_sessions (previous_refresh_token)',
      [],
    );
  },
};
