import { collectRows } from '../collect-rows';
import type { Answer, AvatarRow, Draft, PlayRows, SignInWrite } from '../types';
import { countUndelivered } from './count-undelivered';
import { findAccount } from './find-account';
import { findAvatar } from './find-avatar';
import { pickPlace } from './pick-place';
import { updateGeneration } from './update-generation';
import { writeAccount } from './write-account';
import { writeAvatar } from './write-avatar';
import { writeBase } from './write-base';
import { writeNotices } from './write-notices';
import { writePrefix } from './write-prefix';

export function writeSignIn(draft: Draft, rows: PlayRows, input: SignInWrite): Answer {
  const accountID = input.accountID;
  const nowMs = input.nowMs;
  const old = findAccount(rows, accountID);

  if (old && (old.clockSeenMs > nowMs || old.signInNumber > input.signInNumber)) {
    return 'moved';
  }

  const touched = [
    ...input.bases.map((base) => base.identity.avatarID),
    ...input.kept.map((kept) => kept.avatarID),
  ];

  if (new Set(touched).size !== touched.length) {
    return 'moved';
  }

  const next = new Map<string, AvatarRow>();

  for (const row of collectRows(rows, accountID)) {
    next.set(row.avatar.identity.avatarID, updateGeneration(draft, row));
  }

  for (const base of input.bases) {
    const avatarID = base.identity.avatarID;
    const existing = findAvatar(rows, avatarID);

    if (
      base.identity.accountID !== accountID ||
      (existing && existing.avatar.identity.accountID !== accountID)
    ) {
      return 'moved';
    }

    const prefix = existing ? pickPlace(rows, existing, base.sent.lastStoredID) : null;

    next.set(avatarID, writeBase(draft, base, existing, prefix));
  }

  for (const kept of input.kept) {
    const row = next.get(kept.avatarID);

    if (row?.avatar.identity.historyID !== kept.historyID) {
      return 'moved';
    }

    const lastStoredID = kept.lastStoredID;
    const place = pickPlace(rows, row, lastStoredID);

    next.set(kept.avatarID, writePrefix(draft, row, { lastStoredID, place, reset: true }));
  }

  let undeliveredMs = 0;

  for (const row of next.values()) {
    undeliveredMs += countUndelivered(row);

    writeAvatar(draft, row);
  }

  writeAccount(draft, {
    accountID,
    signInNumber: input.signInNumber,
    timeLeftMs: input.timeLeftMs,
    clockSeenMs: nowMs,
    repliedAtMs: nowMs,
    playingAvatarID: old?.playingAvatarID ?? null,
    isLeaving: false,
    undeliveredMs,
  });

  writeNotices(draft, input.notices);

  return 'saved';
}
