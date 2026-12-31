import type { ServiceName } from '@vers/service-auth';
import type { ServiceCallFailureReason } from '../metrics/record-service-call-failure';
import { recordServiceCallFailure } from '../metrics/record-service-call-failure';
import { recordServiceCallRetry } from '../metrics/record-service-call-retry';
import type { AttemptClock } from './types';

export interface RunBoundedAttemptsOptions {
  readonly clock?: AttemptClock;
  readonly retryable: boolean;
  readonly service: ServiceName;
  readonly signal: AbortSignal;
}

export type BoundedAttemptsOutcome =
  | { readonly cause: unknown; readonly kind: 'aborted' }
  | { readonly cause: unknown; readonly kind: 'failed'; readonly reason: ServiceCallFailureReason }
  | { readonly kind: 'delivered'; readonly response: Response };

const RETRYABLE_ATTEMPTS = 2;
const globalClock: AttemptClock = { clearTimeout, setTimeout };

export async function runBoundedAttempts(
  options: Readonly<RunBoundedAttemptsOptions>,
  sendAttempt: (signal: AbortSignal) => Promise<Response>,
): Promise<BoundedAttemptsOutcome> {
  const clock = options.clock ?? globalClock;
  const attemptCount = options.retryable ? RETRYABLE_ATTEMPTS : 1;

  for (let index = 0; ; index += 1) {
    if (options.signal.aborted) {
      return { cause: options.signal.reason, kind: 'aborted' };
    }

    const isLastAttempt = index === attemptCount - 1;

    if (index > 0) {
      recordServiceCallRetry(options.service);
    }

    const attempt = await sendBoundedAttempt(clock, options.signal, sendAttempt);

    if (attempt.kind === 'response') {
      if (attempt.response.status < 500 || isLastAttempt) {
        return { kind: 'delivered', response: attempt.response };
      }

      try {
        await attempt.response.body?.cancel();
      } catch {
        // an errored body rejects its own cancel; the socket is released either way
      }
    } else if (options.signal.aborted) {
      return { cause: attempt.cause, kind: 'aborted' };
    } else if (isLastAttempt) {
      const reason: ServiceCallFailureReason = attempt.boundFired ? 'timeout' : 'transport';

      recordServiceCallFailure(options.service, reason);

      return { cause: attempt.cause, kind: 'failed', reason };
    }
  }
}

type AttemptResult =
  | { readonly boundFired: boolean; readonly cause: unknown; readonly kind: 'threw' }
  | { readonly kind: 'response'; readonly response: Response };

// the first query after a quiet spell waits 1-5s for Neon to resume its compute, so the bound sits
// well past that
const ATTEMPT_TIMEOUT_MS = 10_000;

async function sendBoundedAttempt(
  clock: AttemptClock,
  callerSignal: AbortSignal,
  sendAttempt: (signal: AbortSignal) => Promise<Response>,
): Promise<AttemptResult> {
  const controller = new AbortController();

  const signal = AbortSignal.any([callerSignal, controller.signal]);
  let boundFired = false;

  const timer: unknown = clock.setTimeout(() => {
    boundFired = true;

    controller.abort();
  }, ATTEMPT_TIMEOUT_MS);

  try {
    // the bound is disarmed the instant the response headers arrive, so it never outlives them and
    // aborts a lazy body read
    return { kind: 'response', response: await sendAttempt(signal) };
  } catch (error) {
    return { boundFired, cause: error, kind: 'threw' };
  } finally {
    clock.clearTimeout(timer);
  }
}
