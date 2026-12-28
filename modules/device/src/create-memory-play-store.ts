import {
  collectRows,
  collectUnsent,
  countLost,
  keepClose,
  matches,
  readAvatar,
  updateClose,
  writeBase,
  writeLinks,
  writeNotices,
  writePrefix,
} from './collect-rows';
import type {
  Account,
  Answer,
  LinksWrite,
  PlayPoint,
  PlayStore,
  Row,
  SavedClose,
  State,
  StoreAnswer,
} from './types';

interface Writer {
  readonly accountID: string;
  readonly token: symbol;
}

const writers = new WeakMap<PlayStore, (accountID: string) => PlayStore>();

export function createWriter(store: PlayStore, accountID: string) {
  const bind = writers.get(store);

  if (!bind) {
    throw new Error('Unknown memory store');
  }

  return bind(accountID);
}

export function createMemoryPlayStore(
  onSaved?: (from: PlayPoint, write: LinksWrite) => void,
): PlayStore {
  let state: State = {
    accounts: new Map(),
    rows: new Map(),
    notices: new Map(),
    content: new Map(),
    sequence: 0,
  };

  let active: Writer | undefined;

  const bind = (accountID: string) => {
    const writer = { accountID, token: Symbol('writer') };

    active = writer;

    for (const row of collectRows(state, accountID)) {
      row.avatar.summary = { ...row.avatar.summary, generation: ++state.sequence };
    }

    return createPort(writer);
  };

  const createPort = (writer?: Writer): PlayStore => {
    const commit = (change: (draft: State) => Answer, saved?: () => void): Promise<StoreAnswer> => {
      const before = state;

      if (writer?.token !== active?.token) {
        return Promise.resolve({ kind: 'moved' });
      }

      try {
        const draft = structuredClone(before);
        const kind = change(draft);

        if (kind === 'saved') {
          for (const account of draft.accounts.values()) {
            account.undeliveredMs = collectRows(draft, account.accountID).reduce(
              (total, row) =>
                total +
                row.totalMs -
                (row.positions.get(row.avatar.sent.lastStoredID)?.playedMs ?? 0),
              0,
            );
          }

          const next = structuredClone(draft);

          if (
            state !== before ||
            writer?.token !== active?.token ||
            writer?.accountID !== active?.accountID
          ) {
            return Promise.resolve({ kind: 'moved' });
          }

          state = next;

          if (
            writer &&
            before.accounts.has(writer.accountID) &&
            !next.accounts.has(writer.accountID)
          ) {
            active = { accountID: writer.accountID, token: Symbol('removed') };
          }

          if (saved) {
            try {
              saved();
            } catch {
              // Observation cannot change an already committed save.
            }
          }
        }

        return Promise.resolve({ kind });
      } catch {
        return Promise.resolve({ kind: 'cannot-save' });
      }
    };

    const owns = (id: string) => !writer || writer.accountID === id;

    const mutate = (
      avatarID: string,
      change: (row: Row, draft: State, account: Account) => Answer,
      nowMs?: number,
      saved?: () => void,
    ) =>
      commit((draft) => {
        const row = draft.rows.get(avatarID);

        if (!row || !owns(row.avatar.identity.accountID)) {
          return 'moved';
        }

        const account = draft.accounts.get(row.avatar.identity.accountID);

        if (!account) {
          return 'moved';
        }

        if (account.isLeaving || row.avatar.sent.endedBy !== null) {
          return 'ended';
        }

        if (nowMs !== undefined) {
          if (nowMs < account.clockSeenMs) {
            return 'moved';
          }

          account.clockSeenMs = nowMs;
        }

        return change(row, draft, account);
      }, saved);

    const mark = (from: PlayPoint, nowMs: number, returning: boolean) =>
      mutate(
        from.avatarID,
        (row, draft) => {
          if (!matches(row, from)) {
            return 'moved';
          }

          const summary = row.avatar.summary;
          const previous = summary.absence;

          if (
            (returning && previous && previous.cutoffMs !== null) ||
            (!returning && previous?.cutoffMs === null)
          ) {
            return 'saved';
          }

          if (
            previous &&
            previous.cutoffMs !== null &&
            previous.cutoffMs > row.avatar.play.playedUntilMs
          ) {
            row.cutoffs.push({ id: previous.id, cutoffMs: previous.cutoffMs });
          }

          const id = returning && previous ? previous.id : String(++draft.sequence);

          row.avatar.summary = { ...summary, absence: { id, cutoffMs: returning ? nowMs : null } };

          return 'saved';
        },
        nowMs,
      );

    const port: PlayStore = {
      readAccount: (id) => Promise.resolve(structuredClone(state.accounts.get(id))),
      readAvatar: (id) => Promise.resolve(readAvatar(state.rows.get(id))),
      readAvatars: (id) =>
        Promise.resolve(structuredClone(collectRows(state, id).map((row) => row.avatar))),
      readNotices: (id) =>
        Promise.resolve(
          structuredClone([...state.notices.values()].filter((notice) => notice.accountID === id)),
        ),
      readContent: (id) => Promise.resolve(structuredClone(state.content.get(id))),
      readSteps: (id, entryID) => {
        const row = state.rows.get(id);
        const steps = row?.avatar.play.openStage?.entryID === entryID ? row.steps : [];

        return Promise.resolve(structuredClone(steps));
      },
      readUnsent: (id) => Promise.resolve(collectUnsent(state.rows.get(id))),
      readUnsentSummary: (id) => Promise.resolve(countLost(collectRows(state, id))),
      readFacts: (id, keys) => {
        const data = state.rows.get(id)?.facts;

        return Promise.resolve({
          read: (key) =>
            keys.some((candidate) => candidate.id === key.id)
              ? structuredClone(data?.get(key.id))
              : undefined,
        });
      },
      readRecords: (id, keys) => {
        const data = state.rows.get(id)?.records;

        return Promise.resolve({
          read: (key) =>
            keys.some((candidate) => candidate.id === key.id)
              ? structuredClone(data?.get(key.id))
              : undefined,
        });
      },
      writeAbsence: (from, nowMs) => mark(from, nowMs, false),
      writeReturn: (from, nowMs) => mark(from, nowMs, true),
      acknowledgeCloses: (from, ids) =>
        mutate(from.avatarID, (row) => {
          if (row.avatar.identity.historyID !== from.historyID) {
            return 'moved';
          }

          const summary = row.avatar.summary;

          row.avatar.summary = {
            ...summary,
            closes: summary.closes
              .map((close) =>
                close.historyID === from.historyID && ids.includes(close.entryID)
                  ? updateClose(close, { seen: true })
                  : close,
              )
              .filter((close) => keepClose(close)),
          };

          return 'saved';
        }),
      writePaid: (input) =>
        mutate(input.avatarID, (row) => {
          const identity = row.avatar.identity;
          const summary = row.avatar.summary;

          if (
            identity.accountID !== input.accountID ||
            identity.historyID !== input.historyID ||
            summary.generation !== input.generation
          ) {
            return 'moved';
          }

          const paid = new Set(input.paidEntryIDs);

          row.avatar.summary = {
            ...summary,
            closes: summary.closes
              .map((close): SavedClose =>
                close.historyID === input.historyID &&
                close.state === 'stored' &&
                paid.has(close.entryID)
                  ? updateClose(close, { state: 'paid' })
                  : close,
              )
              .filter((close) => keepClose(close)),
          };

          return 'saved';
        }),
      writeLinks: (from, write) =>
        mutate(
          from.avatarID,
          (row, _draft, account) => {
            if (
              from.signInNumber !== undefined &&
              (account.signInNumber !== from.signInNumber ||
                account.playingAvatarID !== from.avatarID)
            ) {
              return 'moved';
            }

            return matches(row, from) ? writeLinks(row, write, account.clockSeenMs) : 'moved';
          },
          write.nowMs,
          onSaved &&
            (() => {
              onSaved(structuredClone(from), structuredClone(write));
            }),
        ),
      writeReply: (write) =>
        mutate(
          write.avatarID,
          (row, draft, account) => {
            const reply = write.reply;
            const nowMs = write.nowMs;
            const outcome = reply.outcome;
            const news = reply.news;
            const lastStoredID = reply.lastStoredID;
            const planNumber = reply.planNumber;

            if (row.avatar.identity.historyID !== write.historyID) {
              return 'moved';
            }

            if (outcome.kind === 'history-unknown') {
              return 'moved';
            }

            const endedBy =
              outcome.kind === 'never' || outcome.kind === 'history-ended' ? outcome.reason : null;

            row.avatar.sent = { lastStoredID, planNumber, news, newsAtMs: nowMs, endedBy };

            writePrefix(draft, row, lastStoredID, outcome.kind === 'resend' || endedBy !== null);

            account.timeLeftMs = news.timeLeftMs;
            account.repliedAtMs = nowMs;

            return 'saved';
          },
          write.nowMs,
        ),
      writePlan: (id, historyID, plan) =>
        mutate(id, (row) => {
          if (row.avatar.identity.historyID !== historyID) {
            return 'moved';
          }

          if ((row.avatar.play.plan?.number ?? -1) < plan.number) {
            row.avatar.play = { ...row.avatar.play, plan };
          }

          return 'saved';
        }),
      writeContent: (version, content) =>
        commit((draft) => {
          draft.content.set(version, content);

          return 'saved';
        }),
      writeFacts: (id, facts) =>
        mutate(id, (row) => {
          for (const fact of facts) {
            row.facts.set(fact.id, fact);
          }

          return 'saved';
        }),
      writePlaying: (accountID, id) =>
        mutate(id, (_row, _draft, account) => {
          if (account.accountID !== accountID) {
            return 'moved';
          }

          account.playingAvatarID = id;

          return 'saved';
        }),
      writeLeaving: (id) =>
        commit((draft) => {
          const account = draft.accounts.get(id);

          if (!account || !owns(id)) {
            return 'moved';
          }

          account.isLeaving = true;

          return 'saved';
        }),
      writeBase: (from, base) =>
        commit((draft) => {
          const accountID = base.identity.accountID;
          const avatarID = base.identity.avatarID;
          const account = draft.accounts.get(accountID);
          const old = draft.rows.get(avatarID);

          if (
            !account ||
            !owns(accountID) ||
            (old && old.avatar.identity.accountID !== accountID)
          ) {
            return 'moved';
          }

          if (account.isLeaving) {
            return 'ended';
          }

          if (
            base.nowMs < account.clockSeenMs ||
            (from ? !old || !matches(old, from) : Boolean(old))
          ) {
            return 'moved';
          }

          writeBase(draft, base);

          account.clockSeenMs = base.nowMs;
          account.repliedAtMs = base.nowMs;
          account.timeLeftMs = base.timeLeftMs;

          return 'saved';
        }),
      writeSignIn: (input) =>
        commit((draft) => {
          const accountID = input.accountID;
          const nowMs = input.nowMs;
          const timeLeftMs = input.timeLeftMs;
          const signInNumber = input.signInNumber;
          const old = draft.accounts.get(accountID);

          if (
            !owns(accountID) ||
            (old && (old.clockSeenMs > nowMs || old.signInNumber > signInNumber))
          ) {
            return 'moved';
          }

          draft.accounts.set(accountID, {
            accountID,
            signInNumber,
            timeLeftMs,
            clockSeenMs: nowMs,
            repliedAtMs: nowMs,
            playingAvatarID: old?.playingAvatarID ?? null,
            isLeaving: false,
            undeliveredMs: 0,
          });

          for (const row of collectRows(draft, accountID)) {
            row.avatar.summary = { ...row.avatar.summary, generation: ++draft.sequence };
          }

          for (const base of input.bases) {
            const existing = draft.rows.get(base.identity.avatarID);

            if (
              base.identity.accountID !== accountID ||
              (existing && existing.avatar.identity.accountID !== accountID)
            ) {
              return 'moved';
            }

            writeBase(draft, base);
          }

          for (const kept of input.kept) {
            const row = draft.rows.get(kept.avatarID);

            if (
              !row ||
              row.avatar.identity.accountID !== accountID ||
              row.avatar.identity.historyID !== kept.historyID
            ) {
              return 'moved';
            }

            writePrefix(draft, row, kept.lastStoredID, true);
          }

          writeNotices(draft, input.notices);

          return 'saved';
        }),
      writeClock: (id, nowMs, tap) =>
        commit((draft) => {
          const account = draft.accounts.get(id);

          if (!account || !owns(id) || nowMs > account.clockSeenMs) {
            return 'moved';
          }

          if (tap) {
            const row = draft.rows.get(tap.avatarID);

            if (
              !row ||
              !matches(row, tap) ||
              account.isLeaving ||
              account.signInNumber !== tap.signInNumber ||
              account.playingAvatarID !== tap.avatarID
            ) {
              return 'moved';
            }
          }

          const delta = account.clockSeenMs - nowMs;

          account.clockSeenMs = nowMs;
          account.repliedAtMs -= delta;

          for (const row of collectRows(draft, id)) {
            const play = row.avatar.play;
            const sent = row.avatar.sent;
            const summary = row.avatar.summary;

            row.avatar.play = { ...play, playedUntilMs: play.playedUntilMs - delta };
            row.avatar.sent = { ...sent, newsAtMs: sent.newsAtMs - delta };

            const absence = summary.absence;

            if (absence && absence.cutoffMs !== null) {
              row.avatar.summary = {
                ...summary,
                absence: { ...absence, cutoffMs: absence.cutoffMs - delta },
              };
            }

            for (const group of row.cutoffs) {
              group.cutoffMs -= delta;
            }

            for (const link of row.links) {
              link.atMs -= delta;
            }
          }

          return 'saved';
        }),
      removeAccount: (from, notices) =>
        commit((draft) => {
          if (
            !owns(from.accountID) ||
            draft.accounts.get(from.accountID)?.signInNumber !== from.signInNumber
          ) {
            return 'moved';
          }

          for (const row of collectRows(draft, from.accountID)) {
            draft.rows.delete(row.avatar.identity.avatarID);
          }

          draft.accounts.delete(from.accountID);

          writeNotices(draft, notices);

          return 'saved';
        }),
      removeHistory: (historyID, notice) =>
        commit((draft) => {
          const row = [...draft.rows.values()].find(
            (candidate) => candidate.avatar.identity.historyID === historyID,
          );

          if (!row || !owns(row.avatar.identity.accountID)) {
            return 'moved';
          }

          draft.rows.delete(row.avatar.identity.avatarID);

          if (notice) {
            writeNotices(draft, [notice]);
          }

          return 'saved';
        }),
      removeNotice: (id) =>
        commit((draft) => {
          const notice = draft.notices.get(id);

          if (notice && !owns(notice.accountID)) {
            return 'moved';
          }

          draft.notices.delete(id);

          return 'saved';
        }),
      removeSent: (beforeMs) =>
        commit((draft) => {
          for (const row of draft.rows.values()) {
            if (owns(row.avatar.identity.accountID)) {
              row.links = row.links.filter(
                (link) => link.position > row.stored || link.atMs >= beforeMs,
              );
            }
          }

          return 'saved';
        }),
    };

    return port;
  };

  const root = createPort();

  writers.set(root, bind);

  return root;
}
