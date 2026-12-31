import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { buildRPCLink } from '@vers/contract-base';
import type { replayContract } from '@vers/contract-replay';
import { createServiceToken, parseServicePrivateKey } from '@vers/service-auth';
import type { Logger } from '@vers/service-runtime/logging';
import { makeTracingInterceptor, sendLinkRequest } from '@vers/service-utils/orpc';
import invariant from 'tiny-invariant';
import { makeReplayWaker } from './make-replay-waker';

const WAKE_COALESCE_WINDOW_MS = 1000;
const MAX_DELIVERY_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 250;
const PER_ATTEMPT_TIMEOUT_MS = 2000;

interface MakeSendReplayWakeOptions {
  readonly coalesceWindowMs?: number;
  readonly logger: Logger;
  readonly signal?: AbortSignal;
}

export function makeSendReplayWake(options: MakeSendReplayWakeOptions): () => void {
  let clientPromise: Promise<RouterContractClient<typeof replayContract>> | undefined;

  const sendWakeRequest = async (signal: AbortSignal): Promise<unknown> => {
    clientPromise ??= createReplayClient();

    // A build failure clears the cache so the next wake retries it fresh; a wake-call failure below
    // leaves an already-resolved handle untouched, since only this await sits inside the catch.
    let client: RouterContractClient<typeof replayContract>;

    try {
      client = await clientPromise;
    } catch (error) {
      clientPromise = undefined;
      throw error;
    }

    return client.wake({}, { signal });
  };

  return makeReplayWaker({
    coalesceWindowMs: options.coalesceWindowMs ?? WAKE_COALESCE_WINDOW_MS,
    logger: options.logger,
    maxDeliveryAttempts: MAX_DELIVERY_ATTEMPTS,
    perAttemptTimeoutMs: PER_ATTEMPT_TIMEOUT_MS,
    retryBackoffMs: RETRY_BACKOFF_MS,
    sendWake: (attempt) => sendWakeRequest(attempt.signal),
    ...(options.signal !== undefined && { signal: options.signal }),
  }).sendReplayWake;
}

async function createReplayClient(): Promise<RouterContractClient<typeof replayContract>> {
  const privateKey = await parseServicePrivateKey(readRequiredEnv('SERVICE_AUTH_PRIVATE_KEY'));

  return createORPCClient(
    buildRPCLink({
      transportInterceptors: [makeTracingInterceptor()],
      fetch: sendLinkRequest,
      headers: async () => ({
        authorization: `Bearer ${await createServiceToken({ audience: 'replay', issuer: 'service-activity', privateKey })}`,
      }),
      origin: readRequiredEnv('REPLAY_SERVICE_URL'),
      url: '/rpc',
    }),
  );
}

function readRequiredEnv(name: string): string {
  const value = process.env[name];

  invariant(value !== undefined, `${name} must be set before the first wake delivery`);

  return value;
}
