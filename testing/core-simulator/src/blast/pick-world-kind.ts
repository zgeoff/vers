import type { WorldKind } from '../types';

// A third of the runs are offline. The services as real processes are an online world's alone.
export function pickWorldKind(seed: number, hasProcesses: boolean): WorldKind {
  return seed % 3 === 0 && !hasProcesses ? 'offline' : 'online';
}
