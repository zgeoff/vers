import { expect, test } from 'bun:test';
import { runUntilLighthouseMeasures } from './run-until-lighthouse-measures';
import type { LighthouseRun } from './run-until-lighthouse-measures';

test('it returns the score of the first run that ends without a runtime error', async () => {
  const runs: Array<LighthouseRun> = [
    { performance: null, runtimeErrorCode: 'NO_NAVSTART' },
    { performance: null, runtimeErrorCode: 'NO_NAVSTART' },
    { performance: 0.97, runtimeErrorCode: null },
  ];

  const scores = await runUntilLighthouseMeasures(() =>
    Promise.resolve(runs.shift() ?? { performance: null, runtimeErrorCode: 'EXHAUSTED' }),
  );

  expect(scores).toStrictEqual({ performance: 0.97 });
});

test('it returns a missing score from a run without a runtime error, for the finding to report', async () => {
  const scores = await runUntilLighthouseMeasures(() =>
    Promise.resolve({ performance: null, runtimeErrorCode: null }),
  );

  expect(scores).toStrictEqual({ performance: null });
});

test('it throws with each runtime error code once five runs end in runtime errors', async () => {
  await expect(
    runUntilLighthouseMeasures(() =>
      Promise.resolve({ performance: null, runtimeErrorCode: 'NO_NAVSTART' }),
    ),
  ).rejects.toThrow(
    'lighthouse ended 5 runs in runtime errors: NO_NAVSTART, NO_NAVSTART, NO_NAVSTART, NO_NAVSTART, NO_NAVSTART',
  );
});
