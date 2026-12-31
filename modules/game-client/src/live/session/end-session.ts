import { setSignOut } from '../../device/state/set-sign-out';
import type { GameParts } from '../../device/types';

// The device has left the account by now, so only the app's own session is still to end.
export async function endSession(
  parts: Pick<GameParts, 'endSession'>,
  accountID: string,
): Promise<void> {
  setSignOut({ accountID, hasFailed: false });

  const hasEnded = await parts.endSession(accountID);

  if (!hasEnded) {
    setSignOut({ accountID, hasFailed: true });
  }
}
