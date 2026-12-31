import { usePlayStore } from '../state/use-play-store';
import { useDeviceRead } from './use-device-read';

// each node that the active avatar has revealed
export function useSavedMap() {
  const avatarID = usePlayStore((state) => state.activeAvatarID) ?? '';

  return useDeviceRead({
    key: ['readMap', avatarID],
    isEnabled: avatarID !== '',
    read: (device) => device.readMap({ avatarID }),
  });
}
