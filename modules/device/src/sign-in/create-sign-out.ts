import { queueRequest } from '../delivery/queue-request';
import { readAnswer } from '../delivery/read-answer';
import type {
  Device,
  DeviceStatus,
  PlayPorts,
  Run,
  SavedAccount,
  SavedAvatar,
  UnsentFight,
} from '../types';
import { buildLossNotice } from './build-loss-notice';

interface Host {
  readonly holdPlay: <T>(task: () => Promise<T>) => Promise<T>;
  readonly publish: (run: Run, doing: DeviceStatus['doing']) => void;
  readonly signInToStay: (run: Run) => Promise<string>;
}

type Input = Parameters<Device['signOut']>[0];

type SignOut = Awaited<ReturnType<Device['signOut']>>;

export function createSignOut(ports: PlayPorts, host: Host) {
  // Play stops here, before the sign-out waits for a request that is on its way. Otherwise the next
  // fight of a repeat ends during that wait, and the player is asked again without end.
  const markLeaving = (run: Run, input: Input) =>
    host.holdPlay(async () => {
      const store = run.writer.store;

      const unsent = await store.readUnsentSummary(run.accountID);

      if (unsent.fights > input.unsentFights) {
        return { kind: 'more-unsent', unsent } as const;
      }

      return writeMark(run);
    });

  // a sign-in that was on its way takes the mark off again, and more can be played before this turn
  const readMarked = (run: Run, input: Input) =>
    host.holdPlay(async () => {
      const unsent = await run.writer.store.readUnsentSummary(run.accountID);

      if (unsent.fights > input.unsentFights) {
        return { kind: 'more-unsent', unsent } as const;
      }

      const marked = await writeMark(run);

      if (marked.kind !== 'marked') {
        return marked;
      }

      const avatars = await readLeaving(run);

      return { ...marked, avatars };
    });

  const leave = async (run: Run, input: Input) => {
    const marked = await readMarked(run, input);

    if (marked.kind !== 'marked') {
      return marked;
    }

    const answer = await callLeaveDevice(run, marked.account, marked.avatars);

    if (!answer) {
      return { kind: 'no-answer' } as const;
    }

    if (!('kept' in answer)) {
      return { kind: 'refused', hasSignedIn: answer.kind === 'later-sign-in-won' } as const;
    }

    const notices = answer.kind === 'left' ? [] : collectLosses(marked.avatars, answer.kept);

    const removed = await run.writer.store.removeAccount(marked.account, notices);

    if (removed.kind === 'moved') {
      return { kind: 'signed-in-since' } as const;
    }

    if (removed.kind !== 'saved') {
      return { kind: 'no-answer' } as const;
    }

    for (const leaving of marked.avatars) {
      ports.screens.publishChange(leaving.avatar.identity.avatarID);
    }

    host.publish(run, { kind: 'signed-out' });
    run.stop();

    return { kind: 'signed-out' } as const;
  };

  const signOut = async (
    run: Run | undefined,
    input: Input,
    isRepeat = false,
  ): Promise<SignOut> => {
    if (!run) {
      const session = await ports.session.readSession();

      if (!session) {
        return { kind: 'signed-out' };
      }

      if (session.accountID !== input.accountID) {
        return { kind: 'signed-in-since' };
      }

      const account = await ports.store.readAccount(session.accountID);

      return { kind: account ? 'no-answer' : 'signed-out' };
    }

    if (run.accountID !== input.accountID) {
      return { kind: 'signed-in-since' };
    }

    const marked = await markLeaving(run, input);

    if (marked.kind !== 'marked') {
      return marked;
    }

    host.publish(run, { kind: 'stopped', reason: 'waiting-for-server' });

    const answer = await queueRequest(run, () => leave(run, input));

    if (answer.kind !== 'refused') {
      return answer;
    }

    // only a whole sign-in takes the mark off again
    const joined = await host.signInToStay(run);

    if (answer.hasSignedIn) {
      return { kind: 'signed-in-since' };
    }

    if (joined !== 'signed-in') {
      return { kind: 'no-answer' };
    }

    // when no more is unsent than the player agreed to lose, there is nothing to ask again
    if (!isRepeat) {
      return signOut(run, input, true);
    }

    const unsent = await run.writer.store.readUnsentSummary(run.accountID);

    return unsent.fights > input.unsentFights
      ? { kind: 'more-unsent', unsent }
      : { kind: 'no-answer' };
  };

  return (run: Run | undefined, input: Input) => signOut(run, input);
}

async function writeMark(run: Run) {
  const store = run.writer.store;

  const account = await store.readAccount(run.accountID);

  if (!account) {
    return { kind: 'signed-out' } as const;
  }

  const saved = await store.writeLeaving(run.accountID);

  return saved.kind === 'saved'
    ? ({ kind: 'marked', account } as const)
    : ({ kind: 'no-answer' } as const);
}

interface Leaving {
  readonly avatar: SavedAvatar;
  readonly fights: ReadonlyArray<UnsentFight>;

  // the entries that a request may have landed with no answer, in order
  readonly sentIDs: ReadonlyArray<string>;
}

async function readLeaving(run: Run) {
  const store = run.writer.store;
  const leaving: Array<Leaving> = [];

  const avatars = await store.readAvatars(run.accountID);

  for (const avatar of avatars) {
    const avatarID = avatar.identity.avatarID;

    const fights = await store.readUnsentFights(avatarID);
    const links = await store.readUnsent(avatarID);

    const sentIDs = links.flatMap((link) => (link.kind === 'entry' ? [link.entry.id] : []));

    leaving.push({ avatar, fights, sentIDs });
  }

  return leaving;
}

function callLeaveDevice(run: Run, account: SavedAccount, avatars: ReadonlyArray<Leaving>) {
  const keep = avatars.map((leaving) => ({
    avatarID: leaving.avatar.identity.avatarID,
    historyID: leaving.avatar.identity.historyID,
    lastStoredID: leaving.avatar.sent.lastStoredID,
  }));

  const signInNumber = account.signInNumber;

  return readAnswer(run, run.game.leaveDevice({ deviceID: run.deviceID, signInNumber, keep }));
}

interface Kept {
  readonly avatarID: string;
  readonly lastEntryID: string | null;
}

function collectLosses(avatars: ReadonlyArray<Leaving>, kept: ReadonlyArray<Kept>) {
  return avatars.flatMap((leaving) => {
    const avatar = leaving.avatar;
    const avatarID = avatar.identity.avatarID;
    const lastID = kept.find((row) => row.avatarID === avatarID)?.lastEntryID;
    const landed = leaving.sentIDs.indexOf(lastID ?? '');
    const storedIDs = leaving.sentIDs.slice(0, landed + 1);
    const reason = avatar.sent.endedBy ?? 'taken-over';

    const notice = buildLossNotice(avatar, {
      fights: leaving.fights,
      storedIDs,
      reason,
      nextHistoryID: null,
    });

    return notice.lost ? [notice] : [];
  });
}
