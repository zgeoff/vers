import { collectRows } from '../collect-rows';
import type { PlayStore } from '../types';
import { buildNumber } from './build-number';
import { buildPlaceSelection } from './build-place-selection';
import { ACCOUNTS, AVATARS } from './constants';
import { countUndelivered } from './count-undelivered';
import { findAccount } from './find-account';
import { findAvatar } from './find-avatar';
import { matches } from './matches';
import { pickPlace } from './pick-place';
import { pickRows } from './pick-rows';
import { removeAvatar } from './remove-avatar';
import { removeSent } from './remove-sent';
import { shiftClock } from './shift-clock';
import type { Commit, StoreWriter } from './types';
import { writeAccount } from './write-account';
import { writeAvatar } from './write-avatar';
import { writeBase } from './write-base';
import { writeNotices } from './write-notices';
import { writeSignIn } from './write-sign-in';

type AccountWrites = Pick<
  PlayStore,
  | 'removeAccount'
  | 'removeHistory'
  | 'removeNotice'
  | 'removeSent'
  | 'writeBase'
  | 'writeClock'
  | 'writeContent'
  | 'writeLeaving'
  | 'writeSignIn'
>;

export function createAccountWrites(commit: Commit, writer: StoreWriter): AccountWrites {
  return {
    writeContent: (version, content) =>
      commit(
        content,
        () => [],
        (draft, _rows, value) => {
          draft.puts.push({ table: 'content', id: [version], value });

          return 'saved';
        },
      ),
    writeLeaving: (id) =>
      commit(
        null,
        () => [ACCOUNTS],
        (draft, rows) => {
          const account = findAccount(rows, id);

          if (!account || !writer.owns(id)) {
            return 'moved';
          }

          writeAccount(draft, { ...account, isLeaving: true });

          return 'saved';
        },
      ),
    writeBase: (from, baseWrite) =>
      commit(
        { from, base: baseWrite },
        (input) => {
          const avatarID = input.base.identity.avatarID;

          return [
            ACCOUNTS,
            { table: 'avatar', ids: [[avatarID]] },
            buildPlaceSelection(avatarID, [input.base.sent.lastStoredID]),
          ];
        },
        (draft, rows, input) => {
          const base = input.base;
          const accountID = base.identity.accountID;
          const account = findAccount(rows, accountID);
          const old = findAvatar(rows, base.identity.avatarID);

          if (
            !account ||
            !writer.owns(accountID) ||
            (old && old.avatar.identity.accountID !== accountID)
          ) {
            return 'moved';
          }

          if (account.isLeaving) {
            return 'ended';
          }

          if (
            base.nowMs < account.clockSeenMs ||
            (input.from ? !old || !matches(old, input.from) : old !== undefined)
          ) {
            return 'moved';
          }

          const prefix = old ? pickPlace(rows, old, base.sent.lastStoredID) : null;

          writeAvatar(draft, writeBase(draft, base, old, prefix));

          writeAccount(draft, {
            ...account,
            clockSeenMs: base.nowMs,
            repliedAtMs: base.nowMs,
            timeLeftMs: base.timeLeftMs,
            undeliveredMs: account.undeliveredMs - countUndelivered(old),
          });

          return 'saved';
        },
      ),
    writeSignIn: (signIn) =>
      commit(
        signIn,
        (input) => [
          ACCOUNTS,
          AVATARS,
          ...input.bases.map((base) =>
            buildPlaceSelection(base.identity.avatarID, [base.sent.lastStoredID]),
          ),
          ...input.kept.map((kept) => buildPlaceSelection(kept.avatarID, [kept.lastStoredID])),
        ],
        (draft, rows, input) =>
          writer.owns(input.accountID) ? writeSignIn(draft, rows, input) : 'moved',
      ),
    writeClock: (id, nowMs, tapPoint) =>
      commit(
        tapPoint,
        () => [ACCOUNTS, AVATARS],
        (draft, rows, tap) => {
          const account = findAccount(rows, id);

          if (!account || !writer.owns(id) || nowMs > account.clockSeenMs) {
            return 'moved';
          }

          const avatars = collectRows(rows, id);

          if (
            tap &&
            (account.isLeaving ||
              account.signInNumber !== tap.signInNumber ||
              account.playingAvatarID !== tap.avatarID ||
              !avatars.some((row) => matches(row, tap)))
          ) {
            return 'moved';
          }

          const deltaMs = account.clockSeenMs - nowMs;

          for (const row of avatars) {
            writeAvatar(draft, shiftClock(row, deltaMs));
          }

          writeAccount(draft, {
            ...account,
            clockSeenMs: nowMs,
            repliedAtMs: account.repliedAtMs - deltaMs,
          });

          return 'saved';
        },
      ),
    removeAccount: (from, lossNotices) =>
      commit(
        { from, notices: lossNotices },
        () => [ACCOUNTS, AVATARS],
        (draft, rows, input) => {
          const accountID = input.from.accountID;

          if (
            !writer.owns(accountID) ||
            findAccount(rows, accountID)?.signInNumber !== input.from.signInNumber
          ) {
            return 'moved';
          }

          for (const row of collectRows(rows, accountID)) {
            removeAvatar(draft, row.avatar.identity.avatarID);
          }

          draft.removes.push({ table: 'account', ids: [[accountID]] });

          if (writer.isBound) {
            const removed = buildNumber(draft);

            draft.meta = { ...draft.meta, writer: removed };
          }

          writeNotices(draft, input.notices);

          return 'saved';
        },
      ),
    removeHistory: (historyID, lossNotice) =>
      commit(
        lossNotice,
        () => [ACCOUNTS, AVATARS],
        (draft, rows, notice) => {
          const row = pickRows(rows, 'avatar').find(
            (candidate) => candidate.value.avatar.identity.historyID === historyID,
          )?.value;

          if (!row || !writer.owns(row.avatar.identity.accountID)) {
            return 'moved';
          }

          const account = findAccount(rows, row.avatar.identity.accountID);

          if (account) {
            writeAccount(draft, {
              ...account,
              undeliveredMs: account.undeliveredMs - countUndelivered(row),
            });
          }

          removeAvatar(draft, row.avatar.identity.avatarID);

          if (notice) {
            writeNotices(draft, [notice]);
          }

          return 'saved';
        },
      ),
    removeNotice: (id) =>
      commit(
        null,
        () => [{ table: 'notice', ids: [[id]] }],
        (draft, rows) => {
          const notice = pickRows(rows, 'notice')[0]?.value;

          if (notice && !writer.owns(notice.accountID)) {
            return 'moved';
          }

          draft.removes.push({ table: 'notice', ids: [[id]] });

          return 'saved';
        },
      ),
    removeSent: (beforeMs) =>
      commit(
        null,
        () => [AVATARS],
        (draft, rows) => {
          for (const row of pickRows(rows, 'avatar')) {
            if (writer.owns(row.value.avatar.identity.accountID)) {
              draft.next = removeSent(row.value, beforeMs, draft.next);
            }
          }

          return 'saved';
        },
      ),
  };
}
