import { QA_EMAIL_DOMAIN } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';

interface SessionInput {
  readonly accountID: string;
  readonly sessionID: string;
}

export function checkSession(file: SQLiteFile, input: SessionInput, nowMs: number) {
  const [user] = file.read(
    queries
      .selectFrom('accounts_sessions')
      .innerJoin('accounts_users', 'accounts_users.id', 'accounts_sessions.user_id')
      .select('accounts_users.email')
      .where('accounts_sessions.id', '=', input.sessionID)
      .where('accounts_sessions.user_id', '=', input.accountID)
      .where('accounts_sessions.verified', '=', 1)
      .where('accounts_sessions.expires_at_ms', '>', nowMs),
  );

  return user === undefined
    ? { kind: 'ended' as const }
    : { kind: 'live' as const, isQA: user.email.endsWith(`@${QA_EMAIL_DOMAIN}`) };
}
