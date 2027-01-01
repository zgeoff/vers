import { recordRetry } from '../payment/record-payment';
import type { AddVersion, Replay } from '../types';
import type { createVersionStore } from './create-version-store';

type Answer = Awaited<ReturnType<AddVersion>>;

type Input = Parameters<AddVersion>[0];

interface AdmissionParts {
  readonly now: () => number;
  readonly replay: Pick<Replay, 'playChains'>;
  readonly store: Pick<
    ReturnType<typeof createVersionStore>,
    'readNext' | 'writeReleased' | 'writeVersion'
  >;
  readonly schedule: (delayMs: number, retry: () => Promise<Answer>) => () => void;
}

interface Retry {
  kind: 'busy' | 'stopped' | 'unknown';
  delayMs: number;
}

export function createVersionAdmission(parts: AdmissionParts) {
  let stopped = false;
  let pending: { key: string; answer: Promise<Answer> } | null = null;
  let waiting: { key: string; cancel: () => void } | null = null;
  let retry: Retry | null = null;

  const run = async (input: Input): Promise<Answer> => {
    const key = JSON.stringify([input.checkedAgainst, input.rulesFile?.hash, input.content]);

    if (pending && pending.key !== key) {
      await Promise.allSettled([pending.answer]);

      return run(input);
    }

    if (stopped || waiting?.key === key) {
      return { kind: 'not-checked' };
    }

    if (pending) {
      return pending.answer;
    }

    const answer = runCheck(input, key);

    pending = { key, answer };

    try {
      return await answer;
    } finally {
      pending = null;
    }
  };

  const runCheck = async (input: Input, key: string): Promise<Answer> => {
    const next = parts.store.readNext(input);

    if (next.kind === 'unchanged' && input.content?.kind === 'released') {
      parts.store.writeReleased(input.content.document);
    }

    if (next.kind !== 'next') {
      return next;
    }

    if (waiting) {
      waiting.cancel();

      waiting = null;
      retry = null;
    }

    // a saved file played its chains when it was saved
    const answer =
      next.isNewFile && input.rulesFile
        ? await parts.replay.playChains(
            { hash: next.fileHash, source: next.source },
            input.rulesFile.results.chains,
          )
        : { kind: 'match' as const };

    if (stopped) {
      return { kind: 'not-checked' };
    }

    if (answer.kind === 'differs') {
      retry = null;

      return { kind: 'chain-differs', chain: answer.chain };
    }

    if (answer.kind !== 'match') {
      recordRetry(answer.kind);

      retry = pickRetry(answer.kind, retry);

      const cancel = parts.schedule(retry.delayMs, () => {
        waiting = null;

        return run(input);
      });

      waiting = { key, cancel };

      return { kind: 'not-checked' };
    }

    retry = null;

    return parts.store.writeVersion(next, parts.now());
  };

  return {
    run,
    readRetryMs: () => retry?.delayMs ?? 1000,
    stop() {
      stopped = true;
      waiting?.cancel();
      waiting = null;
    },
  };
}

function pickRetry(kind: Retry['kind'], previous: Retry | null): Retry {
  const doubledMs = previous?.kind === kind ? previous.delayMs * 2 : null;

  if (kind === 'busy') {
    return { kind, delayMs: 1000 };
  }

  if (kind === 'stopped') {
    return { kind, delayMs: Math.min(doubledMs ?? 60_000, 3_600_000) };
  }

  // the replay service may only be starting, and a new game has no version to play until it answers
  return { kind, delayMs: Math.min(doubledMs ?? 1000, 300_000) };
}
