import { usePlayStore } from '../state/use-play-store';
import { useDeviceRead } from './use-device-read';

// the active avatar as this device has saved it, or null when it has none of it
export function useSavedAvatar() {
  const avatarID = usePlayStore((state) => state.activeAvatarID) ?? '';

  return useDeviceRead({
    key: ['readAvatar', avatarID],
    isEnabled: avatarID !== '',
    read: (device) => device.readAvatar({ avatarID }),
  });
}
