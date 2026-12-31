import type { FrameItem } from '../types';
import { updateSwings } from './update-swings';
import { usePlayStore } from './use-play-store';

export function setWatchedFrame(watched: FrameItem) {
  usePlayStore.setState((state) => ({ watched, swings: updateSwings(state.swings, watched) }));
}
