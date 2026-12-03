import { defineBench } from '@zgeoff/rig/bench';
import { buildBenchInput } from './build-bench-input';
import { createSimulationDriver } from './core/create-simulation-driver';

const SIMULATED_HOUR_MS = 3_600_000;

export default defineBench({
  name: 'replay driver · 1 simulated hour',
  budget: '60ms',
  run: async () => {
    const input = buildBenchInput();
    const driver = createSimulationDriver(input.activity, input.avatar);

    await driver.advanceToDuration(SIMULATED_HOUR_MS);
  },
});
