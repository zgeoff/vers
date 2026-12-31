import type { DeviceLink } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';

const MOST_TRIES = 3;

// Ends the run. A repeat can open its next fight between the tap and the answer, so it leaves
// whichever fight is open by then.
export async function runLeave(
  device: Pick<DeviceLink, 'leaveStage' | 'readAvatar'>,
  avatarID: string,
): Promise<void> {
  for (let count = 0; count < MOST_TRIES; count += 1) {
    const avatar = await device.readAvatar({ avatarID });

    const run = avatar === null || 'kind' in avatar ? null : pickCurrentRun(avatar);

    if (run === null) {
      return;
    }

    // between two fights no stage is open, and the device ends the repeat whatever this names
    const answer = await device.leaveStage({ avatarID, stageID: run.stageID ?? run.nodeID });

    if (answer.kind !== 'refused' || answer.reason !== 'another-fight-is-open') {
      return;
    }
  }
}
