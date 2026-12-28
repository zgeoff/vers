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

  const flush = async () => {
    while (available()) {
      const result = await playThrough(cutoff, available);

      if (result.kind === 'written') {
        continue;
      }

      if (
        result.kind !== 'idle' &&
        !(result.kind === 'refused' && result.reason === 'no-avatar-chosen')
      ) {
        return false;
      }

      break;
    }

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
          return false;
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

export async function sendAvatars(
  run: Run,
  send: (run: Run, avatarID: string) => ReturnType<Run['writer']['send']>,
  retryMs = 1000,
) {
  let delayMs = Number.POSITIVE_INFINITY;
  let unanswered = false;

  const avatars = await run.writer.store.readAvatars(run.accountID);

  for (const avatar of avatars) {
    if (!run.writer.current() || run.signal.aborted) {
      break;
    }

    const result = await send(run, avatar.identity.avatarID);

    if (typeof result === 'string') {
      unanswered = true;
      delayMs = Math.min(delayMs, retryMs);
    } else if (result.kind === 'wait') {
      delayMs = Math.min(delayMs, result.retryAfterMs);
    } else if (result.kind === 'landed' || result.kind === 'resend') {
      const remainingLinks = await run.writer.store.readUnsent(avatar.identity.avatarID);

      const next = remainingLinks.length > 0 ? 0 : (result.askAgainMs ?? 60_000);

      delayMs = Math.min(delayMs, next);
    }
  }

  return { delayMs: Number.isFinite(delayMs) ? delayMs : 60_000, unanswered };
}
