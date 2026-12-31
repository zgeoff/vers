import { createLinePort } from './create-line-port';
import type { LinePort } from './create-line-port';
import type { LinkPort } from './types';

interface ProgramPages {
  readonly receive: (line: string) => void;

  // the window is gone, and its page with it
  readonly close: () => void;
}

// Takes the page of the program's one window, and each later one in its place, such as after a
// reload.
export function acceptProgramPages(
  writeLine: (line: string) => void,
  onPage: (port: LinkPort) => void,
): ProgramPages {
  let current: LinePort | undefined;

  return {
    receive: (line) => {
      if (!line.startsWith('{')) {
        current?.receive(line);

        return;
      }

      current?.close();
      const port = createLinePort(writeLine);

      current = port;

      writeLine(line);
      onPage(port);
    },
    close: () => {
      current?.close();
    },
  };
}
