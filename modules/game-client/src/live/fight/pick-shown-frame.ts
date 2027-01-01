import type { CurrentRun, FrameItem } from '../../device/types';

// The frame that belongs to the run. While a repeat goes from one fight to the next, the last one
// stays up, so the fight never blinks away. A fight of another kind is from the run before it.
export function pickShownFrame(run: CurrentRun, watched: FrameItem | null): FrameItem | null {
  if (watched === null) {
    return null;
  }

  if (watched.stageID === run.stageID) {
    return watched;
  }

  const [nodeID] = watched.stageID.split(':');
  const isSameRun = nodeID === run.nodeID && watched.activityID === run.activityID;
  const isBetween = run.stageID === null || watched.end !== 'running';

  return isSameRun && isBetween ? watched : null;
}
