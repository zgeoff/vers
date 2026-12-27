import type { Link, RunningService } from '@vers/caller';
import { createHTTPLink } from './create-http-link';
import { startWatchdog } from './start-watchdog';
import type { Boot, Listening } from './types';

interface FileHandle {
  close: () => void;
}

export async function startListener(
  boot: Boot,
  start: (link: Link<unknown>) => Promise<RunningService>,
  file?: FileHandle,
): Promise<Listening> {
  const http = createHTTPLink(boot);
  let end: (() => void) | undefined;
  let opening = false;

  try {
    boot.beginStep?.('loops');
    end = (boot.startWatchdog ?? startWatchdog)();

    const stopWatch = () => {
      end?.();
      end = undefined;
    };

    const running = await start({
      open: async (calls) => {
        opening = true;
        boot.beginStep?.('link');

        try {
          const listener = await http.link.open(calls);

          return {
            stop: async () => {
              try {
                await listener.stop();
              } finally {
                stopWatch();
              }
            },
          };
        } catch (error) {
          stopWatch();
          throw error;
        }
      },
    });

    return {
      url: http.readURL(),
      replaced: running.replaced,
      stop: running.stop,
    };
  } catch (error) {
    end?.();

    // openLink owns the file once opening starts.
    if (!opening) {
      file?.close();
    }

    throw error;
  }
}
