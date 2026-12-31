import type { PlayPorts } from '@vers/device';

// The connection is back. A page that comes to the front wakes the device by itself.
export function createBrowserWakes(
  scope: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
): PlayPorts['wakes'] {
  return {
    subscribe: (onWake) => {
      scope.addEventListener('online', onWake);

      return () => {
        scope.removeEventListener('online', onWake);
      };
    },
  };
}
