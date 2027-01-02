import { pickTrouble } from './pick-trouble';
import type { StateReports, WorkerStates } from './types';

// Says whether the game can play, and records a fault for each worker that can't.
export function reportStates(reports: StateReports, states: WorkerStates): void {
  reports.writeTrouble(pickTrouble(states.game));

  for (const service of ['game', 'features'] as const) {
    const state = states[service];

    if (state.kind === 'failed' || state.kind === 'silent') {
      reports.recordFault(
        new Error(`The offline ${service} worker is ${state.kind}`, { cause: state.why }),
      );
    }
  }
}
