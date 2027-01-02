import type { Page } from '@vers/device';
import type { LocalSave, ServerCalls } from '@vers/device-contract';
import { acceptProgramPages, serveDevice } from '@vers/link-worker';
import type { LinkPort } from '@vers/link-worker';
import { createBackgroundWork } from '@zgeoff/std';

export interface ProgramPlay {
  readonly openPage: () => Page;

  // the calls that the window's screens make by themselves
  readonly server: ServerCalls;
  readonly stop: () => Promise<void>;
}

// one save that this run of the program plays
export interface RunningPlay {
  // pending while the game can't play
  readonly play: Promise<ProgramPlay>;

  // null for an account's avatars, which no file holds
  readonly save: Promise<LocalSave<Blob>> | null;

  // brings the avatars of a new sign-in to this device
  readonly takeSignIn: () => Promise<void>;

  // true once only another run can play
  readonly isOver: () => boolean;
}

interface ProgramParts {
  // pending for as long as nothing can play here, and a page waits that long for its answers
  readonly play: Promise<ProgramPlay>;

  // answers the calls of the app around the game
  readonly serveApp: (port: LinkPort) => void;

  // asked for each new page. True ends the program, because only the next one can play for that page
  readonly mustRestart: () => boolean;

  // each ends with the window
  readonly input: AsyncIterable<string>;
  readonly writeLine: (line: string) => void;
  readonly reportError: (error: unknown) => void;
}

// The program beside the window, which plays until the window ends or a page needs another program.
export async function startProgram(parts: ProgramParts): Promise<void> {
  const background = createBackgroundWork({ onError: parts.reportError });
  let isLeaving = false;

  const pages = acceptProgramPages(parts.writeLine, (ports) => {
    if (parts.mustRestart()) {
      isLeaving = true;
    } else {
      parts.serveApp(ports.app);
      background.run('serve the page', () => servePage(parts.play, ports));
    }
  });

  for await (const line of parts.input) {
    pages.receive(line);

    if (isLeaving) {
      break;
    }
  }

  pages.close();

  // null when nothing has started to play yet
  const play = await Promise.race([parts.play, Promise.resolve(null)]);

  await play?.stop();
}

async function servePage(starting: Promise<ProgramPlay>, port: LinkPort) {
  let isOpen = true;

  port.addEventListener('close', () => {
    isOpen = false;
  });

  const play = await starting;

  if (isOpen) {
    serveDevice(port, { ...play.openPage(), server: play.server });
  }
}
