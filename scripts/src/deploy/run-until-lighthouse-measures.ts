import type { LighthouseScores } from './find-lighthouse-finding';

export interface LighthouseRun {
  readonly performance: number | null;
  readonly runtimeErrorCode: string | null;
}

// Lighthouse ends some runs with a runtime error such as NO_NAVSTART, a trace it failed to record,
// and its message says to run it again. A failed run takes seconds where a measured one takes about
// a minute, so these reruns cost little.
const RUNTIME_ERROR_RERUNS = 4;

export async function runUntilLighthouseMeasures(
  runAudit: () => Promise<LighthouseRun>,
): Promise<LighthouseScores> {
  const runtimeErrorCodes: Array<string> = [];

  for (let attempt = 0; attempt <= RUNTIME_ERROR_RERUNS; attempt++) {
    const run = await runAudit();

    if (run.runtimeErrorCode === null) {
      return { performance: run.performance };
    }

    console.log(`lighthouse run ${attempt + 1} ended in runtime error ${run.runtimeErrorCode}`);
    runtimeErrorCodes.push(run.runtimeErrorCode);
  }

  throw new Error(
    `lighthouse ended ${runtimeErrorCodes.length} runs in runtime errors: ${runtimeErrorCodes.join(', ')}`,
  );
}
