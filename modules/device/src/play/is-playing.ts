import type { SavedPlay } from '../types';
import { pickNextRun } from './plan/pick-next-run';

// whether time passes for the avatar, between two fights too
export function isPlaying(play: Pick<SavedPlay, 'core' | 'openStage' | 'plan'>): boolean {
  return play.openStage !== null || pickNextRun(play) !== null;
}
