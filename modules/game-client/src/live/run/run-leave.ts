import type { DeviceLink } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';

const MOST_TRIES = 3;

// Ends the run that the player saw on a node. A repeat can open its next fight between the tap and
// the answer, so it leaves whichever fight is open there by then. A run that another tab started on
// another node goes on.
export async function runLeave(
  device: Pick<DeviceLink, 'leaveStage' | 'readAvatar'>,
  avatarID: string,
  nodeID: string,
): Promise<void> {
  for (let count = 0; count < MOST_TRIES; count += 1) {
    const avatar = await device.readAvatar({ avatarID });

    const run = avatar === null || 'kind' in avatar ? null : pickCurrentRun(avatar);

    if (run?.nodeID !== nodeID) {
      return;
    }

    // between two fights no stage is open, and the device ends the repeat whatever this names
    const answer = await device.leaveStage({ avatarID, stageID: run.stageID ?? run.nodeID });

    if (answer.kind !== 'refused' || answer.reason !== 'another-fight-is-open') {
      return;
    }
  }
}
