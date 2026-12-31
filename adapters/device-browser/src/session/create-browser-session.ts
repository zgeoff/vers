import type { PlayPorts } from '@vers/device';
import { ONLY_KEY } from '../constants';
import { withInstall } from '../with-install';
import { buildSessionChannelName } from './build-session-channel-name';

// Who is signed in, as the page last wrote it. It is known with no connection.
export function createBrowserSession(name: string): PlayPorts['session'] {
  let currentID: string | null = null;

  const channel = new BroadcastChannel(buildSessionChannelName(name));

  channel.addEventListener('message', (event: MessageEvent<unknown>) => {
    currentID = typeof event.data === 'string' ? event.data : null;
  });

  return {
    readSession: async () => {
      const read = await withInstall(name, async (database) => {
        const tx = database.transaction(['session', 'device'], 'readwrite');
        const devices = tx.objectStore('device');

        const saved = await tx.objectStore('session').get(ONLY_KEY);
        const known = await devices.get(ONLY_KEY);

        const deviceID = known ?? crypto.randomUUID();

        if (known === undefined) {
          await devices.put(deviceID, ONLY_KEY);
        }

        await tx.done;

        return { saved, deviceID };
      });

      currentID = read.saved?.signInID ?? null;

      if (!read.saved) {
        return null;
      }

      const own = read.saved;

      return {
        accountID: own.accountID,
        deviceID: read.deviceID,
        isCurrent: () => currentID === own.signInID,
      };
    },
  };
}
