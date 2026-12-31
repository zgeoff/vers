import { Text } from '@vers/design-system';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';

// while a run goes on, how much of it this device alone holds
export function SaveStatusLine() {
  const avatar = useSavedAvatar().data;
  const unsent = useDeviceRead({ key: ['readUnsent'], read: (device) => device.readUnsent() }).data;

  if (!avatar || !unsent || pickCurrentRun(avatar) === null) {
    return null;
  }

  return <Text>This device: saved · {formatReceived(unsent.fights)}</Text>;
}

function formatReceived(fights: number): string {
  if (fights === 0) {
    return 'server has every finished fight';
  }

  return `${fights} ${fights === 1 ? 'fight waits' : 'fights wait'} to be sent`;
}
