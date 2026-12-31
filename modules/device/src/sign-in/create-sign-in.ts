import { queueRequest } from '../delivery/queue-request';
import { readAnswer } from '../delivery/read-answer';
import { prepareVersions, refreshReveals } from '../open-avatar';
import type { Device, DeviceStatus, PlayPorts, Run } from '../types';
import { createSignOut } from './create-sign-out';
import { readServerAvatar } from './read-server-avatar';
import { reopenAvatar } from './reopen-avatar';

interface Host {
  readonly current: (run: Run) => boolean;
  readonly holdPlay: <T>(task: () => Promise<T>) => Promise<T>;
  readonly publish: (run: Run, doing: DeviceStatus['doing']) => void;

  // the session works again
  readonly clearSignIn: () => void;
}

export function createSignIn(ports: PlayPorts, host: Host) {
  const attach = (run: Run, way: 'again' | 'start' | 'to-stay' = 'start') =>
    queueRequest(run, async () => {
      if (way === 'again') {
        const account = await run.writer.store.readAccount(run.accountID);

        // only the player may undo their own sign-out
        if (account?.isLeaving === true) {
          return 'leaving' as const;
        }
      }

      return run.writer.attach(
        {
          createSignInNumber: () => readAnswer(run, ports.game.createSignInNumber()),
          takeDevice: (input) => readAnswer(run, ports.game.takeDevice(input)),
          readServerAvatar: (avatarID, fights) => readServerAvatar(ports, run, avatarID, fights),
          holdPlay: host.holdPlay,
        },
        way !== 'start',
      );
    });

  // Signs in before the device plays, and tries again until an answer comes.
  const start = async (run: Run, wait: (delayMs: number) => Promise<void>) => {
    const tryStart = () => Promise.race([attach(run), run.stopped]);

    let answer = await tryStart();

    let retryMs = 1000;

    while (answer === 'no-answer' && host.current(run) && !run.isSessionOver) {
      host.publish(run, { kind: 'stopped', reason: 'needs-connection' });

      await wait(retryMs);

      retryMs = Math.min(60_000, retryMs * 2);

      answer = await tryStart();
    }

    return answer;
  };

  const joining = new WeakMap<Run, ReturnType<typeof takeAccount>>();

  const join = async (run: Run, stays: boolean) => {
    const joined = joining.get(run) ?? takeAccount(run, stays);

    joining.set(run, joined);

    try {
      return await joined;
    } finally {
      joining.delete(run);
    }
  };

  const signInAgain = (run: Run) => join(run, false);

  // Signs in for a player who stays, which takes off the mark of a sign-out that got no answer.
  const signInToStay = async (run: Run) => {
    const answer = await join(run, true);

    // it shared a sign-in that the device had started by itself
    return answer === 'leaving' ? join(run, true) : answer;
  };

  const takeAccount = async (run: Run, stays: boolean) => {
    run.isSignInDue = true;
    run.isSessionOver = false;

    const way = stays ? 'to-stay' : 'again';

    const answer = await attach(run, way);

    if (!host.current(run) || (answer !== 'signed-in' && answer !== 'later-sign-in-won')) {
      return answer;
    }

    run.isSignInDue = false;

    if (answer === 'signed-in') {
      host.clearSignIn();

      const avatars = await run.writer.store.readAvatars(run.accountID);

      await publishSaved(
        run,
        avatars.map((avatar) => avatar.identity.avatarID),
      );
    }

    return answer;
  };

  const answerSignIn = async (run: Run): ReturnType<Device['signIn']> => {
    const answer = await signInToStay(run);

    if (!host.current(run)) {
      return { kind: 'stopped', reason: 'signed-out' };
    }

    if (answer === 'signed-in' || answer === 'later-sign-in-won') {
      return { kind: answer };
    }

    if (answer === 'cannot-save') {
      return { kind: 'stopped', reason: answer };
    }

    return {
      kind: 'stopped',
      reason: run.isSessionOver ? 'signed-out' : 'needs-connection',
    };
  };

  const reopen = async (run: Run, avatarID: string) => {
    const answer = await queueRequest(run, () => reopenAvatar(ports, run, avatarID));

    if (!host.current(run)) {
      return 'no-answer';
    }

    // only a whole sign-in may drop the play of an avatar that the game doesn't have
    if (answer === 'not-found') {
      const joined = await signInAgain(run);

      return joined === 'signed-in' ? 'reopened' : 'no-answer';
    }

    if (answer === 'signed-out') {
      ports.screens.publishChange(avatarID);
      host.publish(run, { kind: 'signed-out' });
      run.stop();

      return 'reopened';
    }

    if (answer !== 'removed' && answer !== 'saved') {
      return 'no-answer';
    }

    await publishSaved(run, [avatarID]);

    return 'reopened';
  };

  const publishSaved = async (run: Run, avatarIDs: ReadonlyArray<string>) => {
    // a new state comes with no revealed node, and a fight can't start without one
    for (const avatarID of avatarIDs) {
      await refreshReveals(ports, run, avatarID);
      await prepareVersions(ports, run, avatarID);
    }

    if (!host.current(run)) {
      return;
    }

    host.publish(run, { kind: 'idle' });

    for (const avatarID of avatarIDs) {
      ports.screens.publishChange(avatarID);
    }

    run.wake();
    run.notify();
  };

  const signOut = createSignOut(ports, { ...host, signInToStay });

  return { start, signInAgain, answerSignIn, reopen, signOut };
}
