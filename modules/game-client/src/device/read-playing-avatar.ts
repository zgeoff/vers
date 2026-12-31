import type { DeviceLink } from '@vers/device-contract';
import { pickCurrentRun } from './pick-current-run';

interface PlayingAvatar {
  readonly avatarID: string;
  readonly name: string;
}

// the avatar on this device that has a fight open or one to repeat
export async function readPlayingAvatar(
  device: Pick<DeviceLink, 'listAvatars' | 'readAvatar'>,
): Promise<PlayingAvatar | null> {
  const listed = await device.listAvatars();

  if ('kind' in listed) {
    return null;
  }

  const saved = await Promise.all(
    listed.map((avatar) => device.readAvatar({ avatarID: avatar.avatarID })),
  );

  for (const avatar of saved) {
    if (avatar !== null && !('kind' in avatar) && pickCurrentRun(avatar) !== null) {
      return { avatarID: avatar.identity.avatarID, name: avatar.identity.name };
    }
  }

  return null;
}
