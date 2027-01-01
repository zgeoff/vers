import type { ShownStatus } from '@vers/device-contract';
import { usePlayStore } from './use-play-store';

// A device that is starting says that nobody is signed in, too, so only one that played has left.
export function setDeviceStatus(status: ShownStatus) {
  usePlayStore.setState((state) => {
    const before = state.status?.doing.kind ?? 'signed-out';
    const isSignedOut = status.doing.kind === 'signed-out';

    return {
      status,
      hasLeft: isSignedOut && (state.hasLeft || before !== 'signed-out'),
      hasClosedStop: state.hasClosedStop && status.doing.kind === 'stopped',
    };
  });
}
