import type { FileShape } from '@vers/sqlite';
import { createAccounts } from './create-accounts';
import { createAppCodes } from './create-app-codes';
import { createAppSessions } from './create-app-sessions';

export const accountsShape = {
  name: 'accounts.db',
  applicationID: 0x76670002,
  migrations: [createAccounts, createAppCodes, createAppSessions],
  onRestore: (all) => {
    all('DELETE FROM accounts_app_codes', []);
    all('DELETE FROM accounts_step_up_grants', []);
    all('DELETE FROM accounts_pending_transactions', []);
    all('DELETE FROM accounts_sessions', []);
    all("DELETE FROM accounts_verifications WHERE type <> '2fa'", []);
    all('DELETE FROM accounts_emails', []);

    all(
      `UPDATE accounts_users
    SET password_reset_token = NULL, password_reset_token_expires_at_ms = NULL`,
      [],
    );
  },
} as const satisfies FileShape;
