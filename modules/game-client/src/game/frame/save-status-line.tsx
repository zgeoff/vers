import { useQuery } from '@tanstack/react-query';
import { Text } from '@vers/design-system';
import { match } from 'ts-pattern';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import type { StorageAnswer } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';

// While a run goes on, how much of it this device alone holds. A line above each screen says why play
// stopped, and a stop can mean that nothing was saved.
export function SaveStatusLine() {
  const avatar = useSavedAvatar().data;
  const unsent = useDeviceRead({ key: ['readUnsent'], read: (device) => device.readUnsent() }).data;
  const hasStopped = usePlayStore((state) => state.status?.doing.kind === 'stopped');
  const parts = useGameParts();

  const storage = useQuery({
    queryKey: ['readStorage'],
    queryFn: parts.readStorage,
    networkMode: 'always',
    staleTime: Infinity,
  }).data;

  if (!avatar || !unsent || hasStopped || pickCurrentRun(avatar) === null) {
    return null;
  }

  const facts = [
    'This device: saved',
    ...(parts.play.kind === 'offline' ? [] : [formatReceived(unsent.fights)]),
    `Offline saves: ${formatStorage(storage)}`,
  ];

  return <Text>{facts.join(' · ')}</Text>;
}

function formatReceived(fights: number): string {
  if (fights === 0) {
    return 'server has every finished fight';
  }

  return `${fights} ${fights === 1 ? 'fight waits' : 'fights wait'} to be sent`;
}

// a browser can keep the player's answer waiting for as long as its own question is open
function formatStorage(storage: StorageAnswer | undefined): string {
  return match(storage)
    .with('kept', () => 'kept')
    .with('best-effort', () => 'best effort')
    .with('not-offered', () => 'not offered by this browser')
    .with(undefined, () => 'not answered yet')
    .exhaustive();
}
