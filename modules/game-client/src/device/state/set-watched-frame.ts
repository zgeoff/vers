import type { FrameItem } from '../types';
import { updateHits } from './update-hits';
import { updateSwings } from './update-swings';
import { usePlayStore } from './use-play-store';

export function setWatchedFrame(watched: FrameItem) {
  const [nodeID = ''] = watched.stageID.split(':');

  usePlayStore.setState((state) => ({
    watched,
    ended: watched.closeID === null ? state.ended : watched,
    swings: updateSwings(state.swings, watched),
    closedAt:
      watched.closeID === null
        ? state.closedAt
        : new Map([...state.closedAt, [watched.closeID, nodeID]]),
    hits: updateHits(state.hits, watched),
  }));
}
