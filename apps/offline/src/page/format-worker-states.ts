import type { WorkerState, WorkerStates } from './types';

export function formatWorkerStates(states: WorkerStates): string {
  if (states.game.kind === 'starting') {
    return 'Starting…';
  }

  if (states.game.kind === 'failed') {
    return `The game could not start${formatReason(states.game)}`;
  }

  if (states.game.kind === 'silent') {
    return 'The game is not answering';
  }

  if (states.features.kind === 'ready') {
    return 'Game and features ready';
  }

  return states.features.kind === 'starting'
    ? 'Game ready, features starting'
    : `Game ready, features unavailable${formatReason(states.features)}`;
}

function formatReason(state: WorkerState) {
  return state.why === null ? '' : `: ${state.why}`;
}
