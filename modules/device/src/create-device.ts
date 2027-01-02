import { createDeviceWriter } from './create-device-writer';
import { deliverDue } from './delivery/deliver-due';
import { queueRequest } from './delivery/queue-request';
import { readAnswer } from './delivery/read-answer';
import { sendAll } from './delivery/send-all';
import { sendAvatars } from './delivery/send-avatars';
import { createGearCalls } from './gear/create-gear-calls';
import { syncRights } from './gear/sync-rights';
import { openAvatar, prepareVersions, refreshReveals } from './open-avatar';
import { playStage } from './play-stage';
import { NOT_RUNNING } from './play/constants';
import { createFrameFeed } from './play/create-frame-feed';
import { createQueue } from './play/create-queue';
import { isForFight } from './play/is-for-fight';
import { isPlaying } from './play/is-playing';
import { isWaitingForNews } from './play/is-waiting-for-news';
import { openStore } from './play/open-store';
import { pickCatchUp } from './play/pick-catch-up';
import { pickDoing } from './play/pick-doing';
import { pickPlayEnd } from './play/pick-play-end';
import { writeRunChoice } from './play/plan/write-run-choice';
import { submitTap } from './play/submit-tap';
import type { BoundTap, PlayTap } from './play/types';
import { createSignIn } from './sign-in/create-sign-in';
import { removeStoppedNotice } from './sign-in/remove-stopped-notice';
import type {
  Device,
  DeviceStatus,
  PlayPoint,
  PlayPorts,
  PlayStore,
  Run,
  StoreAnswer,
  TapAnswer,
} from './types';

export function createDevice(ports: PlayPorts): Device {
  let running: Promise<void> | undefined;
  let startup: PromiseWithResolvers<Run | null> | undefined;
  let active: Run | undefined;
  let status: DeviceStatus = { ...NOT_RUNNING, mustUpdate: false };
  const queue = createQueue();
  const enqueue = queue.enqueue;
  const current = (run: Run) => active === run && !run.signal.aborted && run.writer.current();

  const tell = (change: Partial<DeviceStatus>) => {
    status = { ...status, ...change };

    ports.screens.publishStatus(status);
  };

  // it stays true for as long as this app runs, because only a newer app can change the answer
  const askToUpdate = () => {
    tell({ mustUpdate: true });
  };

  const publish = (run: Run, doing: DeviceStatus['doing']) => {
    if (current(run)) {
      tell({ doing, playsUntilMs: doing.kind === 'stopped' ? null : run.playsUntilMs });
    }
  };

  const record = (
    from: Pick<PlayPoint, 'avatarID'>,
    write: (store: PlayStore) => Promise<StoreAnswer>,
    visibility: boolean,
  ): Promise<StoreAnswer> => {
    const run = active;

    return enqueue(async (): Promise<StoreAnswer> => {
      if (!run || !current(run)) {
        return { kind: 'moved' };
      }

      const store = run.writer.store;

      if (visibility) {
        const account = await store.readAccount(run.accountID);

        if (!current(run) || account?.playingAvatarID !== from.avatarID) {
          return { kind: 'moved' };
        }
      }

      const result = await write(store);

      if (current(run) && result.kind === 'saved') {
        ports.screens.publishChange(from.avatarID);
      }

      return result;
    });
  };

  const signIn = createSignIn(ports, {
    current,
    publish,
    holdPlay: enqueue,
    clearSignIn: () => {
      status = { ...status, mustSignIn: false };
    },
  });

  const play = async (
    run: Run,
    action: BoundTap | null,
    dueMs: number,
    options: { triesLeft?: number; available?: () => boolean } = {},
  ): Promise<TapAnswer | { kind: 'idle' | 'step-differs' }> => {
    const available = options.available ?? (() => true);
    const store = run.writer.store;

    const account = await store.readAccount(run.accountID);

    if (!available() || !current(run) || !account) {
      return { kind: 'refused', reason: 'signed-out' };
    }

    if (account.isLeaving) {
      return { kind: 'refused', reason: 'waiting-for-server' };
    }

    if (account.playingAvatarID === null) {
      return { kind: 'refused', reason: 'no-avatar-chosen' };
    }

    if (action && account.playingAvatarID !== action.avatarID) {
      return { kind: 'refused', reason: 'another-avatar-is-playing' };
    }

    const avatar = await store.readAvatar(account.playingAvatarID);

    if (!avatar || avatar.identity.accountID !== run.accountID) {
      return { kind: 'refused', reason: 'no-avatar-chosen' };
    }

    if (
      action &&
      (action.generation !== avatar.summary.generation ||
        action.historyID !== avatar.identity.historyID ||
        action.signInNumber !== account.signInNumber)
    ) {
      return { kind: 'refused', reason: 'waiting-for-server' };
    }

    if (action && !isForFight(action, avatar.play.openStage?.entryID)) {
      return { kind: 'refused', reason: 'another-fight-is-open' };
    }

    // a reply that landed since the tap has saved a later time, and the save's clock never goes back
    // while the computer's own runs on
    const nowMs =
      account.clockSeenMs <= ports.clock.now() ? Math.max(dueMs, account.clockSeenMs) : dueMs;

    const catchUp = pickCatchUp(run, avatar, nowMs);

    run.catchUpFrom = catchUp?.fromMs ?? null;

    if (catchUp && !isWaitingForNews(status)) {
      publish(run, catchUp);
    }

    const result = await playStage({
      frames: run.frames,
      stopped: run.stopped,
      clockSeenMs: account.clockSeenMs,
      deviceID: run.deviceID,
      signInNumber: account.signInNumber,
      ports: { ...ports, store },
      avatar,
      action,
      nowMs,
      current: () => current(run) && available(),
      onStage: (lengthMs) => {
        run.playsUntilMs = pickPlayEnd(account, { ...avatar.play, lengthMs });
      },
    });

    if (!current(run) || !available()) {
      return result.kind === 'written' ? result : { kind: 'refused', reason: 'signed-out' };
    }

    if (result.kind === 'moved') {
      const triesLeft = options.triesLeft ?? 5;

      if (triesLeft > 0) {
        return play(run, action, dueMs, { ...options, triesLeft: triesLeft - 1 });
      }

      return { kind: 'refused', reason: 'waiting-for-server' };
    }

    if (result.kind === 'refused' && result.reason === 'update-needed') {
      if (!avatar.play.openStage) {
        publish(run, { kind: 'stopped', reason: 'update-needed' });
      }
    } else if (result.kind === 'stopped') {
      ports.faults.recordFault({ kind: 'cannot-save', cause: result });

      publish(run, { kind: 'stopped', reason: 'cannot-save' });
    } else if (result.kind === 'step-differs') {
      publish(run, { kind: 'stopped', reason: 'step-differs' });
    } else if (result.kind === 'refused' && !action) {
      // the plan has a fight to play or to start, and this is what stands in its way
      publish(run, { kind: 'stopped', reason: result.reason });
    } else if (result.kind === 'written' || result.kind === 'idle') {
      const reached = { avatarID: avatar.identity.avatarID, atMs: nowMs };

      run.reached = result.kind === 'idle' ? reached : run.reached;

      const saved = await store.readAvatar(account.playingAvatarID);

      const rest = catchUp && saved ? pickCatchUp(run, saved, nowMs) : null;

      // between two fights of a repeat no stage is open, and play goes on
      run.playsUntilMs = saved && isPlaying(saved.play) ? run.playsUntilMs : null;

      publish(run, rest ?? pickDoing(saved?.play, nowMs));
    }

    return result;
  };

  const send = async (run: Run, avatarID: string, refresh = true) => {
    const result = await deliverDue(run, avatarID);

    if (current(run) && result === 'history-unknown') {
      const joined = await signIn.signInAgain(run);

      return joined === 'signed-in' ? 'reopened' : 'no-answer';
    }

    const saved = await run.writer.store.readAvatar(avatarID);

    if (current(run) && saved && saved.sent.endedBy !== null) {
      return signIn.reopen(run, avatarID);
    }

    if (current(run) && typeof result === 'object') {
      if (!refresh) {
        ports.screens.publishChange(avatarID);
        run.notify();

        return result;
      }

      await Promise.all([
        refreshReveals(run, avatarID),
        prepareVersions(ports, run, avatarID),
        syncRights(run, avatarID),
        run.writer.scan(avatarID, (cursor) =>
          current(run)
            ? readAnswer(run, run.game.readRewards({ avatarID, cursor }))
            : Promise.resolve(null),
        ),
      ]);

      if (current(run)) {
        ports.screens.publishChange(avatarID);
      }
    }

    return result;
  };

  const sendDue = async (run: Run, retryMs = 1000) => {
    const joined = run.isSignInDue ? await signIn.signInAgain(run) : null;

    return run.isSignInDue && joined !== 'signed-in'
      ? { delayMs: retryMs, unanswered: true }
      : sendAvatars(run, send, retryMs);
  };

  const tap = (action: PlayTap): Promise<TapAnswer> =>
    active
      ? submitTap(active, action, enqueue, (run, bound) => play(run, bound, ports.clock.now()))
      : Promise.resolve({ kind: 'refused', reason: pickNotRunning() });

  const pickNotRunning = () =>
    status.doing.kind === 'other-tab-plays' ? status.doing.kind : 'signed-out';

  const showWait = () => {
    tell({ ...NOT_RUNNING, doing: { kind: 'other-tab-plays' } });
  };

  const runLoop = async (signal: AbortSignal) => {
    const runAsOwner = async () => {
      status = { ...status, ...NOT_RUNNING };

      const session = await ports.session.readSession();

      if (signal.aborted || !session || !session.isCurrent()) {
        return;
      }

      const stop = Promise.withResolvers<void>();
      const writer = createDeviceWriter(ports.store, session, ports.clock.now);

      const abort = () => {
        stop.resolve();
        writer.stop();
      };

      const run: Run = {
        ...session,
        frames: createFrameFeed(ports.screens),
        game: ports.openGame(session.accountID),
        writer,
        signal,
        stopped: stop.promise,
        stop: abort,
        isSignInDue: false,
        isSessionOver: false,
        askToSignIn: () => {
          if (current(run)) {
            run.isSessionOver = true;

            tell({ mustSignIn: true });
          }
        },
        askToUpdate: () => {
          if (current(run)) {
            askToUpdate();
          }
        },
        setOffline: (isOffline) => {
          if (current(run) && isOffline !== status.isOffline) {
            tell({ isOffline });
          }
        },
        playsUntilMs: null,
        network: Promise.resolve(),
        gearNetwork: Promise.resolve(),
        catchUpFrom: null,
        reached: null,
        wake: () => {},
        notify: () => {},
      };

      active = run;

      signal.addEventListener('abort', abort, { once: true });

      const wait = async (delayMs: number, network: boolean) => {
        const gate = Promise.withResolvers<void>();

        if (network) {
          run.notify = gate.resolve;
        } else {
          run.wake = gate.resolve;
        }

        const cancel = ports.clock.schedule(gate.resolve, delayMs);

        try {
          await Promise.race([gate.promise, stop.promise]);
        } finally {
          cancel();
        }
      };

      let unsubscribe: (() => void) | undefined;

      const subscribe = () => {
        unsubscribe ??= ports.wakes.subscribe(() => {
          run.wake();
          run.notify();
        });
      };

      try {
        const waitToRetry = (delayMs: number) => {
          subscribe();

          return wait(delayMs, true);
        };

        const parts = { faults: ports.faults, current, publish, wait: waitToRetry };

        const opened = await openStore(run, parts);

        if (!current(run) || opened === 'moved') {
          return;
        }

        if (opened === 'newer') {
          askToUpdate();
          publish(run, { kind: 'stopped', reason: 'update-needed' });

          // only a newer app reads this save, and until it comes the player is still signed in
          while (current(run)) {
            await wait(1000, true);
          }

          return;
        }

        const joined = await signIn.start(run, waitToRetry);

        if (!current(run) || joined !== 'signed-in') {
          return;
        }

        const account = await writer.store.readAccount(run.accountID);

        if (account && account.playingAvatarID !== null) {
          const avatar = await writer.store.readAvatar(account.playingAvatarID);

          if (avatar && isPlaying(avatar.play)) {
            await writer.store.writeReturn(
              { ...avatar.identity, lastLinkID: avatar.play.lastLinkID },
              ports.clock.now(),
              { cold: true },
            );
          }
        }

        if (!current(run)) {
          return;
        }

        tell({ doing: { kind: 'idle' }, mustSignIn: run.isSessionOver });

        const playLoop = async () => {
          let wasBehind = false;

          while (current(run)) {
            // a delivery brings more time or newer rules, so a stop for want of them ends by itself
            const result =
              status.doing.kind === 'stopped' && !isWaitingForNews(status)
                ? null
                : await enqueue(() => play(run, null, ports.clock.now()));

            if (!current(run)) {
              return;
            }

            const isBehind = run.catchUpFrom !== null && !isWaitingForNews(status);

            // a catch-up ends many fights a second, so they go together once it ends
            if (!isBehind && (wasBehind || result?.kind === 'written')) {
              run.notify();
            }

            wasBehind = isBehind;

            const delayMs = result?.kind === 'written' ? 0 : 100;

            await wait(delayMs, false);
          }
        };

        const sendLoop = async () => {
          let retryMs = 1000;
          let cleanupAt = 0;

          while (current(run)) {
            const nowMs = ports.clock.now();

            if (nowMs >= cleanupAt) {
              await writer.store.removeSent(nowMs - 3 * 86_400_000);

              cleanupAt = nowMs + 86_400_000;
            }

            const result = await Promise.race([sendDue(run, retryMs), stop.promise]);

            if (current(run) && result) {
              retryMs = result.unanswered ? Math.min(60_000, retryMs * 2) : 1000;

              await wait(result.delayMs, true);
            }
          }
        };

        subscribe();
        startup?.resolve(run);

        await Promise.all([playLoop(), sendLoop()]);
      } finally {
        signal.removeEventListener('abort', abort);
        unsubscribe?.();
        writer.stop();

        active = undefined;

        await queue.settle();

        status = { ...status, ...NOT_RUNNING };
      }
    };

    await ports.writer.runAsWriter(signal, runAsOwner, showWait);
  };

  const chooseAvatar: Device['chooseAvatar'] = async (avatarID) => {
    const run = active;

    if (!run || !current(run)) {
      return { kind: 'refused', reason: pickNotRunning() };
    }

    const store = run.writer.store;

    const existing = await store.readAvatar(avatarID);

    if (!existing) {
      const rows = await store.readAvatars(run.accountID);

      if (rows.some((row) => isPlaying(row.play))) {
        return { kind: 'refused', reason: 'another-avatar-is-playing' };
      }

      const opened = await queueRequest(run, () =>
        current(run) ? openAvatar(ports, run, avatarID) : Promise.resolve(false),
      );

      if (!opened) {
        return { kind: 'refused', reason: 'needs-connection' };
      }
    }

    return enqueue(async () => {
      const avatars = await store.readAvatars(run.accountID);

      if (avatars.some((row) => row.identity.avatarID !== avatarID && isPlaying(row.play))) {
        return { kind: 'refused', reason: 'another-avatar-is-playing' } as const;
      }

      const saved = await store.writePlaying(run.accountID, avatarID);

      if (saved.kind !== 'saved' || !current(run)) {
        return { kind: 'refused', reason: 'waiting-for-server' } as const;
      }

      ports.screens.publishChange(avatarID);

      return { kind: 'chosen' } as const;
    });
  };

  const setRunChoice = (
    choice: Parameters<typeof writeRunChoice>[0]['choice'],
  ): Promise<StoreAnswer> => {
    const run = active;

    if (!run) {
      return Promise.resolve({ kind: 'moved' });
    }

    return enqueue(() =>
      writeRunChoice({
        run,
        choice,
        nowMs: ports.clock.now(),
        isCurrent: () => current(run),
        publishChange: ports.screens.publishChange,
      }),
    );
  };

  return {
    run: async (signal) => {
      let previous = running;

      while (previous) {
        await previous;

        previous = running;
      }

      if (signal.aborted) {
        return;
      }

      startup = Promise.withResolvers<Run | null>();
      running = runLoop(signal);

      try {
        await running;
      } finally {
        startup.resolve(null);

        startup = undefined;
        running = undefined;
      }
    },
    writeName: (avatarID, name) =>
      record({ avatarID }, (store) => store.writeName(avatarID, name), false),
    setOffline: (isOffline) => active?.setOffline(isOffline),
    askToUpdate,
    writeAbsence: (from, nowMs) => record(from, (store) => store.writeAbsence(from, nowMs), true),
    writeReturn: (from, nowMs) => record(from, (store) => store.writeReturn(from, nowMs), true),
    acknowledgeCloses: (from, ids) =>
      record(from, (store) => store.acknowledgeCloses(from, ids), false),
    readStatus: () => status,
    signIn: () =>
      active
        ? signIn.answerSignIn(active)
        : Promise.resolve({ kind: 'stopped', reason: pickNotRunning() }),
    signOut: (input) => signIn.signOut(active, input),
    chooseAvatar,
    startStage: tap,
    leaveStage: tap,
    ...createGearCalls(ports.screens, { getRun: () => active, pickNotRunning, tap, enqueue }),
    endRun: (input) => tap({ ...input, kind: 'end-run' }),
    setAfterDefeat: (afterDefeat) => setRunChoice({ afterDefeat }),
    setAtBreak: (atBreak) => setRunChoice({ atBreak }),

    // a takeover stops the device, and leaves the notice that tells of it
    dismissNotice: (id) =>
      active ? active.writer.store.removeNotice(id) : removeStoppedNotice(ports, id),
    askForNews: async () => {
      if (active) {
        await sendDue(active);
      }
    },
    sendAll: () => {
      const run = active;

      if (!run) {
        return Promise.resolve({ kind: 'no-answer' } as const);
      }

      return sendAll(
        run,
        ports.clock,
        (cutoff, available) => enqueue(() => play(run, null, cutoff, { available })),
        (id) => send(run, id, false),
      );
    },
  };
}
