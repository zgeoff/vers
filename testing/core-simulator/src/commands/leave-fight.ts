import type { Device } from '@vers/device';

export function leaveFight(
  device: Pick<Device, 'leaveStage'> | undefined,
  avatarID: string,
  fight: { id: string } | null,
) {
  if (device && fight) {
    return device.leaveStage({ avatarID, stageID: fight.id });
  }

  return { kind: 'refused', reason: device ? 'stage-not-open' : 'no-avatar-chosen' } as const;
}
