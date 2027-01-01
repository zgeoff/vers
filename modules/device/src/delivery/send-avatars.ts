import { isMissingRules } from '../open-avatar';
import type { Run } from '../types';

export async function sendAvatars(
  run: Run,
  send: (
    run: Run,
    avatarID: string,
  ) => Promise<'reopened' | Awaited<ReturnType<Run['writer']['send']>>>,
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

    if (result === 'reopened') {
      delayMs = 0;
    } else if (typeof result === 'string') {
      unanswered = true;
      delayMs = Math.min(delayMs, retryMs);
    } else if (result.kind === 'wait') {
      delayMs = Math.min(delayMs, result.retryAfterMs);
    } else if (result.kind === 'landed' || result.kind === 'resend') {
      const remainingLinks = await run.writer.store.readUnsent(avatar.identity.avatarID);

      const next = remainingLinks.length > 0 ? 0 : (result.askAgainMs ?? 60_000);

      // with play left to send, the next delivery goes at once and brings the rules itself
      if (isMissingRules(run) && remainingLinks.length === 0) {
        unanswered = true;
        delayMs = Math.min(delayMs, retryMs);
      } else {
        delayMs = Math.min(delayMs, next);
      }
    }
  }

  return { delayMs: Number.isFinite(delayMs) ? delayMs : 60_000, unanswered };
}
