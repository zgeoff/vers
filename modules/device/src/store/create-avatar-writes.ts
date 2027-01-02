import type {
  Answer,
  AvatarRow,
  Draft,
  PlayPoint,
  PlayRows,
  PlayStore,
  SavedAccount,
  SavedClose,
} from '../types';
import { buildPlaceSelection } from './build-place-selection';
import { ACCOUNTS } from './constants';
import { countUndelivered } from './count-undelivered';
import { findAccount } from './find-account';
import { findAvatar } from './find-avatar';
import { formatRowKey } from './format-row-key';
import { keepClose } from './keep-close';
import { matches } from './matches';
import { pickPlace } from './pick-place';
import type { Commit, Mark, StoreWriter } from './types';
import { updateClose } from './update-close';
import { updateSummary } from './update-summary';
import { writeAccount } from './write-account';
import { writeAvatar } from './write-avatar';
import { writeLinks } from './write-links';
import { writeMark } from './write-mark';
import { writePrefix } from './write-prefix';
import { writeRight } from './write-right';

type AvatarWrites = Pick<
  PlayStore,
  | 'acknowledgeCloses'
  | 'writeAbsence'
  | 'writeFacts'
  | 'writeLinks'
  | 'writeName'
  | 'writePaid'
  | 'writePlan'
  | 'writePlaying'
  | 'writeReply'
  | 'writeReturn'
  | 'writeRight'
>;

interface Saved {
  readonly row: AvatarRow;
  readonly account: SavedAccount;
  readonly rows: PlayRows;
}

interface Target {
  readonly avatarID: string;
  readonly nowMs?: number;
  readonly linkIDs?: ReadonlyArray<string | null>;
}

type Decision = Exclude<Answer, 'saved'> | Partial<Pick<Saved, 'account' | 'row'>>;

export function createAvatarWrites(commit: Commit, writer: StoreWriter): AvatarWrites {
  const mutate = <Input>(
    input: Input,
    pickTarget: (copy: Input) => Target,
    decide: (draft: Draft, saved: Saved, copy: Input) => Decision,
  ) =>
    commit(
      input,
      (copy) => {
        const target = pickTarget(copy);

        return [
          ACCOUNTS,
          { table: 'avatar', ids: [[target.avatarID]] },
          buildPlaceSelection(target.avatarID, target.linkIDs ?? []),
        ];
      },
      (draft, rows, copy) => {
        const target = pickTarget(copy);
        const row = findAvatar(rows, target.avatarID);

        if (!row || !writer.owns(row.avatar.identity.accountID)) {
          return 'moved';
        }

        const saved = findAccount(rows, row.avatar.identity.accountID);

        if (!saved) {
          return 'moved';
        }

        if (saved.isLeaving || row.avatar.sent.endedBy !== null) {
          return 'ended';
        }

        const nowMs = target.nowMs ?? saved.clockSeenMs;

        if (nowMs < saved.clockSeenMs) {
          return 'moved';
        }

        const decision = decide(draft, { row, account: saved, rows }, copy);

        if (typeof decision === 'string') {
          return decision;
        }

        const next = decision.row ?? row;
        const account = decision.account ?? saved;

        writeAvatar(draft, next);

        writeAccount(draft, {
          ...account,
          clockSeenMs: nowMs,
          undeliveredMs: account.undeliveredMs + countUndelivered(next) - countUndelivered(row),
        });

        return 'saved';
      },
    );

  const writePoint = (from: PlayPoint, mark: Mark) =>
    mutate(
      from,
      (point) => ({ avatarID: point.avatarID, nowMs: mark.nowMs }),
      (draft, saved, point) =>
        matches(saved.row, point) ? { row: writeMark(draft, saved.row, mark) } : 'moved',
    );

  return {
    writeAbsence: (from, nowMs) => writePoint(from, { nowMs, returning: false, cold: false }),
    writeReturn: (from, nowMs, options) =>
      writePoint(from, { nowMs, returning: true, cold: options?.cold ?? false }),
    acknowledgeCloses: (from, displayedIDs) =>
      mutate(
        { from, displayedIDs },
        (copy) => ({ avatarID: copy.from.avatarID }),
        (_draft, saved, input) => {
          const historyID = input.from.historyID;

          if (saved.row.avatar.identity.historyID !== historyID) {
            return 'moved';
          }

          const ids = new Set(input.displayedIDs);

          // a fight of an older history was lost, and the player is told of it once too
          const row = updateCloses(saved.row, (close) =>
            ids.has(close.entryID) ? updateClose(close, { seen: true }) : close,
          );

          const absence = saved.row.avatar.summary.absence;

          const closes = saved.row.avatar.summary.closes.filter(
            (close) => close.absenceID === absence?.id,
          );

          // the player is told of an earlier time away first, and this one still waits its turn
          const isItsTurn = ids.size === 0 || closes.some((close) => ids.has(close.entryID));
          const isToldOf = closes.every((close) => close.seen || ids.has(close.entryID));

          if (!absence || absence.cutoffMs === null || !isItsTurn || !isToldOf) {
            return { row };
          }

          const summary = { ...row.avatar.summary, absence: { ...absence, skippedMs: 0 } };

          return { row: { ...row, avatar: { ...row.avatar, summary } } };
        },
      ),
    writePaid: (paidWrite) =>
      mutate(
        paidWrite,
        (copy) => ({ avatarID: copy.avatarID }),
        (_draft, saved, input) => {
          const avatar = saved.row.avatar;

          if (
            avatar.identity.accountID !== input.accountID ||
            avatar.identity.historyID !== input.historyID ||
            avatar.summary.generation !== input.generation
          ) {
            return 'moved';
          }

          const paid = new Set(input.paidEntryIDs);

          return {
            row: updateCloses(saved.row, (close) =>
              close.state === 'stored' && paid.has(close.entryID)
                ? updateClose(close, { state: 'paid' })
                : close,
            ),
          };
        },
      ),
    writeLinks: (from, linksWrite) =>
      mutate(
        { from, write: linksWrite },
        (copy) => ({
          avatarID: copy.from.avatarID,
          nowMs: copy.write.nowMs,
          linkIDs: copy.write.links.map((link) =>
            link.kind === 'entry' ? link.entry.id : link.step.id,
          ),
        }),
        (draft, saved, input) => {
          const point = input.from;
          const account = saved.account;

          if (
            !matches(saved.row, point) ||
            (point.signInNumber !== undefined &&
              (account.signInNumber !== point.signInNumber ||
                account.playingAvatarID !== point.avatarID))
          ) {
            return 'moved';
          }

          const row = writeLinks(draft, saved.row, input.write, {
            isSaved: (linkID) => pickPlace(saved.rows, saved.row, linkID) !== null,
            clockSeenMs: account.clockSeenMs,
          });

          return row ? { row } : 'moved';
        },
      ),
    writeReply: (replyWrite) =>
      mutate(
        replyWrite,
        (copy) => ({
          avatarID: copy.avatarID,
          nowMs: copy.nowMs,
          linkIDs: [copy.reply.lastStoredID],
        }),
        (draft, saved, write) => {
          const row = saved.row;
          const reply = write.reply;
          const outcome = reply.outcome;
          const news = reply.news;
          const lastStoredID = reply.lastStoredID;
          const nowMs = write.nowMs;

          if (
            (write.generation !== undefined &&
              write.generation !== row.avatar.summary.generation) ||
            row.avatar.identity.historyID !== write.historyID ||
            outcome.kind === 'history-unknown'
          ) {
            return 'moved';
          }

          const endedBy =
            outcome.kind === 'never' || outcome.kind === 'history-ended' ? outcome.reason : null;

          const sent = {
            lastStoredID,
            planNumber: reply.planNumber,
            news,
            newsAtMs: nowMs,
            endedBy,
          };

          return {
            row: writePrefix(
              draft,
              { ...row, avatar: { ...row.avatar, sent } },
              {
                lastStoredID,
                place: pickPlace(saved.rows, row, lastStoredID),
                reset: outcome.kind === 'resend' || endedBy !== null,
              },
            ),
            account: { ...saved.account, timeLeftMs: news.timeLeftMs, repliedAtMs: nowMs },
          };
        },
      ),
    writeName: (id, newName) =>
      mutate(
        newName,
        () => ({ avatarID: id }),
        (_draft, saved, name) => {
          const avatar = saved.row.avatar;
          const identity = { ...avatar.identity, name };

          return { row: { ...saved.row, avatar: { ...avatar, identity } } };
        },
      ),
    writePlan: (id, historyID, plan, fromMs) =>
      mutate(
        plan,
        () => ({ avatarID: id }),
        (_draft, saved, next) => {
          const avatar = saved.row.avatar;
          const playedUntilMs = fromMs ?? avatar.play.playedUntilMs;

          if (avatar.identity.historyID !== historyID) {
            return 'moved';
          }

          if ((avatar.play.plan?.number ?? -1) >= next.number) {
            return {};
          }

          return {
            row: {
              ...saved.row,
              avatar: { ...avatar, play: { ...avatar.play, plan: next, playedUntilMs } },
            },
          };
        },
      ),
    writeFacts: (id, facts) =>
      mutate(
        facts,
        () => ({ avatarID: id }),
        (draft, _saved, copies) => {
          for (const fact of copies) {
            draft.puts.push({ table: 'fact', id: [id, formatRowKey(fact)], value: fact });
          }

          return {};
        },
      ),
    writeRight: (from, rightChange) =>
      mutate(
        rightChange,
        () => ({ avatarID: from.avatarID }),
        (draft, saved, change) => {
          if (saved.row.avatar.identity.historyID !== from.historyID) {
            return 'moved';
          }

          const row = writeRight(draft, saved.row, change);

          return row ? { row } : 'moved';
        },
      ),
    writePlaying: (accountID, id) =>
      mutate(
        null,
        () => ({ avatarID: id }),
        (_draft, saved) =>
          saved.account.accountID === accountID
            ? { account: { ...saved.account, playingAvatarID: id } }
            : 'moved',
      ),
  };
}

function updateCloses(row: AvatarRow, change: (close: SavedClose) => SavedClose) {
  const closes = row.avatar.summary.closes
    .map((close) => change(close))
    .filter((close) => keepClose(close));

  return updateSummary(row, { closes });
}
