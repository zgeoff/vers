import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';

interface SessionInput {
  readonly accountID: string;
  readonly sessionID: string;
}

export function checkSession(file: SQLiteFile, input: SessionInput, nowMs: number) {
  const rows = file.read(
    queries
      .selectFrom('accounts_sessions')
      .select('id')
      .where('id', '=', input.sessionID)
      .where('user_id', '=', input.accountID)
      .where('verified', '=', 1)
      .where('expires_at_ms', '>', nowMs),
  );

  return { kind: rows.length === 0 ? ('ended' as const) : ('live' as const) };
}
