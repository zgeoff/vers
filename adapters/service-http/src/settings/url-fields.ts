import type { Settings } from '../types';

export const urlFields: Readonly<Record<Settings['service'], ReadonlyArray<string>>> = {
  game: ['REPLAY_URL', 'KEYS_URL', 'ACCOUNTS_URL'],
  accounts: [],
  features: ['GAME_URL'],
  keys: [],
  replay: [],
};
