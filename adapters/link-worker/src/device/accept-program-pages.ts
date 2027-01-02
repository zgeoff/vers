import { createLinePorts } from './create-line-ports';
import type { LinePorts } from './create-line-ports';

interface ProgramPages {
  readonly receive: (line: string) => void;

  // the window is gone, and its page with it
  readonly close: () => void;
}

// Takes the page of the program's one window, and each later one in its place, such as after a
// reload.
export function acceptProgramPages(
  writeLine: (line: string) => void,
  onPage: (ports: LinePorts) => void,
): ProgramPages {
  let current: LinePorts | undefined;

  return {
    receive: (line) => {
      if (!line.startsWith('{')) {
        current?.receive(line);

        return;
      }

      current?.close();
      const ports = createLinePorts(writeLine);

      current = ports;

      writeLine(line);
      onPage(ports);
    },
    close: () => {
      current?.close();
    },
  };
}
