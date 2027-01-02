import { createLinePort } from './create-line-port';
import type { LinePort } from './create-line-port';
import type { LinkPort } from './types';

export interface LinePorts extends LinePort {
  // the app's own calls, such as a sign-in, which a browser has no need of
  readonly app: LinkPort;
}

// no line of the device's port starts with it
const APP_MARK = '@';

// Two ports over the same lines: the device's, and the app's. They open and close together.
export function createLinePorts(writeLine: (line: string) => void): LinePorts {
  const device = createLinePort(writeLine);

  const app = createLinePort((line) => {
    writeLine(APP_MARK + line);
  });

  device.addEventListener('close', app.close);
  app.addEventListener('close', device.close);

  return {
    ...device,
    app,
    receive: (line) => {
      if (line.startsWith(APP_MARK)) {
        app.receive(line.slice(APP_MARK.length));
      } else {
        device.receive(line);
      }
    },
  };
}
