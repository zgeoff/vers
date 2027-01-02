import type { ViewState } from './types';

export function createViewSlice(): ViewState {
  return {
    setup: {
      pool: '',
      activity: '',
      stage: 1,
      difficulty: 1,
      level: 1,
      worn: {},
      seed: '1',
      fights: 1000,
    },
    range: null,
    watchedFight: null,
    isPublishing: false,
  };
}
