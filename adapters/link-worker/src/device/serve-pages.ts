import type { ServerCalls } from '@vers/device-contract';
import { createPlayTrouble } from '../workers/create-play-trouble';
import type { StateReports, TroubleMessage } from '../workers/types';
import type { acceptPages } from './accept-pages';
import { serveDevice } from './serve-device';
import type { ServedPage } from './serve-device';
import type { LinkPort, TroubleNews } from './types';

interface OpenedDevice {
  readonly openPage: () => Pick<ServedPage, 'calls' | 'close'>;
}

interface ServePagesParts<Device extends OpenedDevice> {
  readonly pages: ReturnType<typeof acceptPages>;

  // fails while the save can't open
  readonly openDevice: () => Promise<Device>;
  readonly server: ServerCalls;
  readonly recordFault: StateReports['recordFault'];
}

// Serves the device to each page, and answers with it once its save is open. Until then each page
// hears why the game can't play. Tabs share this worker, so a reload can come back to the one that
// failed, and each page that connects to it makes it try again.
export function servePages<Device extends OpenedDevice>(
  parts: ServePagesParts<Device>,
): Promise<Device> {
  const waiting = new Set<LinkPort>();

  const opened = Promise.withResolvers<Device>();
  let device: Device | null = null;

  const trouble = createPlayTrouble({
    recordFault: parts.recordFault,
    writeTrouble: (next) => {
      for (const port of waiting) {
        sendTrouble(port, next);
      }
    },
  });

  const serve = (port: LinkPort, from: Device) => {
    // the page may still show the trouble of a worker before this one
    sendTrouble(port, null);
    serveDevice(port, { ...from.openPage(), server: parts.server });
  };

  const open = () => {
    trouble.run('open the save', async () => {
      trouble.write(null);

      device = await parts.openDevice();

      for (const port of waiting) {
        serve(port, device);
      }

      waiting.clear();
      opened.resolve(device);
    });
  };

  parts.pages.start((port) => {
    if (device) {
      serve(port, device);

      return;
    }

    waiting.add(port);

    port.addEventListener('close', () => {
      waiting.delete(port);
    });

    if (trouble.isOver()) {
      open();
    }
  });

  open();

  return opened.promise;
}

function sendTrouble(port: LinkPort, trouble: TroubleMessage['trouble']) {
  port.postMessage({ kind: 'trouble', trouble } satisfies TroubleNews);
}
