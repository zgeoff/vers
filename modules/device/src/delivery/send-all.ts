import type { Device, PlayPorts, Run, TapAnswer } from '../types';

export async function sendAll(
  run: Run,
  clock: PlayPorts['clock'],
  playThrough: (
    cutoff: number,
    available: () => boolean,
  ) => Promise<TapAnswer | { kind: 'idle' | 'step-differs' }>,
  send: (id: string) => ReturnType<Run['writer']['send']>,
): ReturnType<Device['sendAll']> {
  const cutoff = clock.now();
  const deadline = Promise.withResolvers<void>();
  let expired = false;

  const cancel = clock.schedule(() => {
    expired = true;

    deadline.resolve();
  }, 15_000);

  const available = () => run.writer.current() && !run.signal.aborted && !expired;

  // Returns whether it played, and whether play stopped for lack of time. Null when it can't go on.
  const playDue = async () => {
    let hasPlayed = false;

    while (available()) {
      const result = await playThrough(cutoff, available);

      if (result.kind === 'written') {
        hasPlayed = true;
        continue;
      }

      const isShort = result.kind === 'refused' && result.reason === 'no-time-left';

      if (
        isShort ||
        result.kind === 'idle' ||
        (result.kind === 'refused' && result.reason === 'no-avatar-chosen')
      ) {
        return { hasPlayed, isShort };
      }

      return null;
    }

    return null;
  };

  const flush = async () => {
    let due = await playDue();

    while (due) {
      const landed = await sendSaved();

      if (!landed || !due.isShort) {
        return landed;
      }

      // the game has the play now, so the account may cover more of what is due
      due = await playDue();

      if (due?.hasPlayed === false) {
        return available();
      }
    }

    return false;
  };

  const sendSaved = async () => {
    const targets = await run.writer.store.readAvatars(run.accountID);

    for (const target of targets) {
      const id = target.identity.avatarID;
      const targetID = target.play.lastLinkID;

      if (
        target.identity.accountID !== run.accountID ||
        target.sent.endedBy !== null ||
        (targetID === null && target.sent.lastStoredID !== null)
      ) {
        return false;
      }

      if (targetID === null) {
        continue;
      }

      while (available()) {
        const before = await run.writer.store.readAvatar(id);

        if (
          !before ||
          before.summary.generation !== target.summary.generation ||
          before.identity.historyID !== target.identity.historyID ||
          before.sent.endedBy !== null
        ) {
          return false;
        }

        const confirmed = await run.writer.store.hasStored(target);

        if (confirmed) {
          break;
        }

        if (!available()) {
          return false;
        }

        const answer = await send(id);

        if (typeof answer === 'string' || answer.kind !== 'landed') {
          return false;
        }

        if (answer.confirmed.length === 0) {
          if (!available() || !(await run.writer.store.hasStored(target))) {
            return false;
          }

          break;
        }
      }
    }

    return run.writer.current() && !run.signal.aborted && !expired;
  };

  try {
    const sent = await Promise.race([flush(), deadline.promise, run.stopped]);

    return { kind: sent === true ? 'sent' : 'no-answer' };
  } finally {
    cancel();
  }
}
