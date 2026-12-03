import { defineBench } from '@zgeoff/rig/bench';
import { buildBenchInput } from './build-bench-input';
import { createSimulation } from './core/create-simulation';
import { SIMULATION_TIMESTEP_MS } from './core/simulation-timestep-ms';
import { isCompletedCheckpoint } from './utils/is-completed-checkpoint';
import { isFailedCheckpoint } from './utils/is-failed-checkpoint';

const SIMULATED_HOUR_MS = 3_600_000;

export default defineBench({
  name: 'live loop with updated listener · 1 simulated hour',
  budget: '1s',
  run: () => {
    const input = buildBenchInput();
    const simulation = createSimulation();

    simulation.addEventListener('updated', () => {});
    simulation.startActivity(input.avatar, input.activity);

    while (simulation.elapsed < SIMULATED_HOUR_MS) {
      const checkpoint = simulation.run(SIMULATION_TIMESTEP_MS);

      if (checkpoint && (isFailedCheckpoint(checkpoint) || isCompletedCheckpoint(checkpoint))) {
        simulation.restartActivity();
      }
    }
  },
});
