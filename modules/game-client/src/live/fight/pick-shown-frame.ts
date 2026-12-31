import type { CurrentRun, FrameItem } from '../../device/types';

// The frame that belongs to the run. While a repeat goes from one fight to the next, the last one
// stays up, so the fight never blinks away.
export function pickShownFrame(run: CurrentRun, watched: FrameItem | null): FrameItem | null {
  if (watched === null) {
    return null;
  }

  if (watched.stageID === run.stageID) {
    return watched;
  }

  const [nodeID] = watched.stageID.split(':');
  const isBetween = run.stageID === null || watched.end !== 'running';

  return nodeID === run.nodeID && isBetween ? watched : null;
}
