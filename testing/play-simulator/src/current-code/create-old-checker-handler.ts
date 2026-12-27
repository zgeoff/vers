import { buildContractMock } from '@vers/client-test-utils/orpc';
import { replayContract } from '@vers/contract-replay';
import { runReplaySegment } from '@vers/service-replay-old';
import type { RunReplaySegmentDeps } from '@vers/service-replay-old';
import type { HttpHandler } from 'msw';
import invariant from 'tiny-invariant';
import { ENGINE_HASH, OLD_CHECKER_URL } from './constants';

// the checker that stays up for the play that was made before an update
export function createOldCheckerHandler(deps: Readonly<RunReplaySegmentDeps>): HttpHandler {
  const checker = buildContractMock({
    baseUrl: OLD_CHECKER_URL,
    contract: replayContract,
    resolveContext: () => ({}),
  });

  return checker.replaySegment.handler(async (opts) => {
    const outcome = await runReplaySegment({ ...deps, simVersion: ENGINE_HASH }, opts.input);

    invariant(outcome.kind === 'replayed', 'the old checker has the engine of the old play');

    return outcome.output;
  });
}
