import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';

interface EndInput {
  readonly refreshToken: string;
}

// Ends the desktop app's session that this token belongs to. One that is gone already counts as
// ended, so the app can repeat the call.
export function endAppSession(file: SQLiteFile, input: EndInput) {
  file.run((tx) => {
    tx.all(
      queries
        .deleteFrom('accounts_sessions')
        .where('refresh_token', '=', input.refreshToken)
        .where('kind', '=', 'app'),
    );
  });

  return { kind: 'ended' as const };
}
