import type { FrameItem } from '../types';
import { updateSwings } from './update-swings';
import { usePlayStore } from './use-play-store';

export function setWatchedFrame(watched: FrameItem) {
  const [nodeID = ''] = watched.stageID.split(':');

  usePlayStore.setState((state) => ({
    watched,
    swings: updateSwings(state.swings, watched),
    closedAt:
      watched.closeID === null
        ? state.closedAt
        : new Map([...state.closedAt, [watched.closeID, nodeID]]),
  }));
}
