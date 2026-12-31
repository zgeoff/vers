import type { PlayNotice, SavedAvatar, UnsentFight } from '../types';
import { countLost } from './count-lost';

interface Loss {
  readonly fights: ReadonlyArray<UnsentFight>;
  readonly storedIDs: ReadonlyArray<string>;
  readonly reason: string;

  // null when the avatar is gone from this device
  readonly nextHistoryID: string | null;
}

export function buildLossNotice(avatar: SavedAvatar, loss: Loss): PlayNotice {
  const identity = avatar.identity;
  const historyID = identity.historyID;
  const lost = countLost(loss.fights, loss.storedIDs);
  const firstID = loss.fights.find((fight) => !loss.storedIDs.includes(fight.entryID))?.entryID;

  return {
    // a history that goes on may lose play twice, and each notice needs its own ID
    id: loss.nextHistoryID === historyID ? (firstID ?? historyID) : historyID,
    accountID: identity.accountID,
    avatarID: identity.avatarID,
    reason: loss.reason,
    lost: lost.fights > 0 ? lost : null,
  };
}
