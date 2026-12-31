import { queueRequest } from '../delivery/queue-request';
import { readAnswer } from '../delivery/read-answer';
import { prepareVersions, refreshReveals } from '../open-avatar';
import type { Device, DeviceStatus, PlayPorts, Run } from '../types';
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
          createSignInNumber: () => readAnswer(ports.game.createSignInNumber()),
          takeDevice: (input) => readAnswer(ports.game.takeDevice(input)),
          readServerAvatar: (avatarID, fights) => readServerAvatar(ports, run, avatarID, fights),
          holdPlay: host.holdPlay,
        },
        isNew,
      ),
    );

  const signInAgain = async (run: Run) => {
    run.isSignInDue = true;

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

    return {
      kind: 'stopped',
      reason: answer === 'cannot-save' ? 'cannot-save' : 'needs-connection',
    };
  };

  const reopen = async (run: Run, avatarID: string) => {
    const store = run.writer.store;

    const answer = await queueRequest(run, () => reopenAvatar(ports, run, avatarID));

    if (!host.current(run) || (answer !== 'removed' && answer !== 'saved')) {
      return 'no-answer';
    }

    await publishSaved(run, [avatarID]);

    const account = await store.readAccount(run.accountID);
    const avatars = await store.readAvatars(run.accountID);

    if (answer === 'removed' && account && avatars.length === 0) {
      await store.removeAccount(account, []);

      host.publish(run, { kind: 'signed-out' });
      run.stop();
    }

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

  return { attach, signInAgain, answerSignIn, reopen };
}
