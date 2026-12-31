import { createORPCClient, isDefinedError } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { buildRPCLink } from '@vers/contract-base';
import type {
  ReplaySegmentInput,
  ReplaySegmentOutput,
  replayContract,
} from '@vers/contract-replay';
import type { DB } from '@vers/db';
import { createServiceToken } from '@vers/service-auth';
import { makeTracingInterceptor, sendLinkRequest } from '@vers/service-utils/orpc';
import { isSimVersionEnded, readCurrentSimVersion, readSimVersion } from '@vers/sim-registry';
import type { CryptoKey } from 'jose';
import type { Kysely } from 'kysely';
import { runReplaySimulation } from '../handlers/run-replay-simulation';

export interface RunReplaySegmentDeps {
  readonly db: Kysely<DB>;

  readonly privateKey: CryptoKey;

  readonly signal?: AbortSignal;

  readonly simVersion: string;

  readonly timeoutMs?: number;
}

export type RunReplaySegmentOutcome =
  | { readonly kind: 'expired' }
  | { readonly kind: 'providerUnavailable' }
  | { readonly kind: 'replayed'; readonly output: ReplaySegmentOutput }
  | { readonly kind: 'unknownVersion' };

export async function runReplaySegment(
  deps: Readonly<RunReplaySegmentDeps>,
  job: ReplaySegmentInput,
): Promise<RunReplaySegmentOutcome> {
  if (job.simVersion === deps.simVersion) {
    return { kind: 'replayed', output: await runReplaySimulation(job) };
  }

  // read before the job's own row: a deploy that lands between the two reads restarts the replaced
  // version's days, so neither version reads as ended
  const current = await readCurrentSimVersion(deps.db);
  const version = await readSimVersion(deps.db, job.simVersion);

  if (version === undefined) {
    return { kind: 'unknownVersion' };
  }

  if (isSimVersionEnded(version, { currentEngineHash: current?.engineHash, now: new Date() })) {
    return { kind: 'expired' };
  }

  try {
    const output = await sendProviderReplaySegment(deps, version.providerUrl, job);

    return { kind: 'replayed', output };
  } catch (error) {
    // a defined error is a genuine misroute; a timeout, a refused connection, and a proxy 5xx
    // answering for a provider that is still booting all arrive as undefined errors
    if (isDefinedError(error)) {
      throw error;
    }

    return { kind: 'providerUnavailable' };
  }
}

const DEFAULT_PROVIDER_DISPATCH_TIMEOUT_MS = 15_000;

async function sendProviderReplaySegment(
  deps: Readonly<RunReplaySegmentDeps>,
  providerURL: string,
  job: ReplaySegmentInput,
): Promise<ReplaySegmentOutput> {
  const token = await createServiceToken({
    audience: 'replay-provider',
    issuer: 'service-replay',
    privateKey: deps.privateKey,
  });

  const client: RouterContractClient<typeof replayContract> = createORPCClient(
    buildRPCLink({
      transportInterceptors: [makeTracingInterceptor()],
      fetch: sendLinkRequest,
      headers: { authorization: `Bearer ${token}` },
      origin: providerURL,
      url: '/rpc',
    }),
  );

  const timeout = AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_PROVIDER_DISPATCH_TIMEOUT_MS);

  return client.replaySegment(job, {
    signal: deps.signal === undefined ? timeout : AbortSignal.any([deps.signal, timeout]),
  });
}
