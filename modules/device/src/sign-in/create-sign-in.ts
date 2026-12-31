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
  const attach = (run: Run, isNew = false) =>
    queueRequest(run, () =>
      run.writer.attach(
        {
          createSignInNumber: () => readAnswer(run, ports.game.createSignInNumber()),
          takeDevice: (input) => readAnswer(run, ports.game.takeDevice(input)),
          readServerAvatar: (avatarID, fights) => readServerAvatar(ports, run, avatarID, fights),
          holdPlay: host.holdPlay,
        },
        isNew,
      ),
    );

  const joining = new WeakMap<Run, ReturnType<typeof takeAccount>>();

  const signInAgain = async (run: Run) => {
    const joined = joining.get(run) ?? takeAccount(run);

    joining.set(run, joined);

    try {
      return await joined;
    } finally {
      joining.delete(run);
    }
  };

  const takeAccount = async (run: Run) => {
    run.isSignInDue = true;
    run.isSessionOver = false;

    const answer = await attach(run, true);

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
    const answer = await signInAgain(run);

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

  const signOut = createSignOut(ports, { ...host, signInAgain });

  return { attach, signInAgain, answerSignIn, reopen, signOut };
}
