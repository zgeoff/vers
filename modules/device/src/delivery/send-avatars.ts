import { readMissingRules } from '../play/read-missing-rules';
import type { Run } from '../types';

const IDLE_MS = 60_000;

// an avatar can't fight without its rules, so the player may be waiting for them
const MISSING_RULES_MS = 3000;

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
  let isIdle = false;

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

      const next = remainingLinks.length > 0 ? 0 : result.askAgainMs;

      isIdle ||= next === null;
      delayMs = Math.min(delayMs, next ?? IDLE_MS);
    }
  }

  // read after the pass, because an avatar can open and miss its rules while another one sends
  if (isIdle && readMissingRules(run).size > 0) {
    delayMs = Math.min(delayMs, MISSING_RULES_MS);
  }

  return { delayMs: Number.isFinite(delayMs) ? delayMs : IDLE_MS, unanswered };
}
