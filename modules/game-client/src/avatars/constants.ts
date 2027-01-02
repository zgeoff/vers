import type { WayToPlay } from '../device/types';

// what a player reads for each way to play
export const WAY_TITLES: Readonly<Record<WayToPlay, string>> = {
  trade: 'Trade',
  'self-found': 'Self-Found',
  offline: 'Completely Offline',
};
