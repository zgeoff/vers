import { createBackgroundWork } from '@zgeoff/std';
import type { LinePort } from './create-line-port';
import { openProgramPort } from './open-program-port';

export interface WindowCommands {
  // hands over each line of the program from here on, and null once the program has ended
  readonly connect: (onLine: (line: string | null) => void) => Promise<unknown>;

  // fails while no program runs
  readonly send: (line: string) => Promise<unknown>;
}

// The page's port to the program, through the window that owns the program.
export function openWindowPort(commands: WindowCommands): LinePort {
  const background = createBackgroundWork({
    onError: () => {
      port.close();
    },
  });

  let sending = commands.connect((line) => {
    if (line === null) {
      port.close();
    } else {
      port.receive(line);
    }
  });

  // the window may take two commands in any order, so each waits for the one before it
  const port = openProgramPort((line) => {
    const previous = sending;

    sending = (async () => {
      await previous;

      await commands.send(line);
    })();

    background.run('send a line', () => sending);
  });

  return port;
}
