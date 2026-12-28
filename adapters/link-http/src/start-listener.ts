import type { Link, RunningService } from '@vers/caller';
import { createQueries } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import { createHTTPLink } from './create-http-link';
import { startWatchdog } from './start-watchdog';
import type { Boot, Listening } from './types';

type FileHandle = Pick<SQLiteFile, 'close'> | Pick<SQLiteFile, 'close' | 'read' | 'processNumber'>;

export async function startListener(
  boot: Boot & { readonly statNames?: ReadonlyArray<string> },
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

    const url = http.readURL();

    if (boot.listen || !file || !('read' in file)) {
      return { ...running, url };
    }

    const replacement = Promise.withResolvers<void>();

    const query = createQueries<{ process: { number: number } }>()
      .selectFrom('process')
      .select('number');

    const check = () => {
      try {
        if (file.read(query)[0]?.number !== file.processNumber) {
          replacement.resolve();
        }
      } catch (error) {
        replacement.reject(error);
      }
    };

    const timer = setInterval(check, 500);

    return {
      url,
      replaced: Promise.race([running.replaced, replacement.promise]),
      stop: () => {
        clearInterval(timer);

        return running.stop();
      },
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
