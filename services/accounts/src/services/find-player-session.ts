import type { Tx } from '@vers/sqlite';
import { classifyRefresh } from '../session/classify-refresh';
import { queries } from '../tables/queries';

interface PlayerSession {
  readonly accountID: string;
  readonly sessionID: string;
}

// it changes nothing for a token that was replaced, so a background request can't sign a player out
export function findPlayerSession(
  tx: Tx,
  refreshToken: string,
  nowMs: number,
): PlayerSession | null {
  const [row] = tx.all(
    queries
      .selectFrom('accounts_sessions')
      .selectAll()
      .where('verified', '=', 1)
      .where('expires_at_ms', '>', nowMs)
      .where((where) =>
        where.or([
          where('refresh_token', '=', refreshToken),
          where('previous_refresh_token', '=', refreshToken),
        ]),
      ),
  );

  if (row === undefined) {
    return null;
  }

  const decision = classifyRefresh(
    {
      createdAt: new Date(row.created_at_ms),
      expiresAt: new Date(row.expires_at_ms),
      previousRefreshToken: row.previous_refresh_token,
      refreshToken: row.refresh_token,
      rotationGraceUntil:
        row.rotation_grace_until_ms === null ? null : new Date(row.rotation_grace_until_ms),
      userId: row.user_id,
    },
    refreshToken,
    new Date(nowMs),
  );

  const isLive =
    decision.kind === 'grace' || decision.kind === 'renew' || decision.kind === 'rotate';

  return isLive ? { accountID: row.user_id, sessionID: row.id } : null;
}
