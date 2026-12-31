import { usePlayStore } from '../state/use-play-store';
import { useDeviceRead } from './use-device-read';

// what the content calls each thing, or null until this device has saved some
export function useContent() {
  const avatarID = usePlayStore((state) => state.activeAvatarID) ?? '';

  return useDeviceRead({
    key: ['readContent', avatarID],
    isEnabled: avatarID !== '',
    read: (device) => device.readContent({ avatarID }),
  });
}
