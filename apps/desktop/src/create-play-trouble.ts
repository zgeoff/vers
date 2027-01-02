import { createBackgroundWork } from '@zgeoff/std';
import type { AppState } from './app-calls/app-contract';

type Trouble = AppState['trouble'];

export interface TroubleParts {
  // why the game can't play, and null when it can
  readonly writeTrouble: (trouble: Trouble) => void;
  readonly recordFault: (fault: unknown) => void;
}

interface PlayTrouble {
  readonly write: (trouble: Trouble) => void;

  // starts the play beside the page, which then shows that it failed
  readonly run: (name: string, start: () => Promise<unknown>) => void;

  // true once only another run can play
  readonly isOver: () => boolean;
}

// Why one run of the program can't play. Only a program that still answers can tell the page, so a
// save that can't open never ends it.
export function createPlayTrouble(parts: TroubleParts): PlayTrouble {
  let trouble: Trouble = null;

  const write = (next: Trouble) => {
    trouble = next;

    parts.writeTrouble(next);
  };

  const background = createBackgroundWork({
    onError: (error) => {
      parts.recordFault(error);

      // what failed may have said more already
      if (trouble === null) {
        write('failed');
      }
    },
  });

  return {
    write,
    run: background.run,

    // a save that another program holds opens here by itself
    isOver: () => trouble !== null && trouble !== 'other-tab',
  };
}
