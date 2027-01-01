import { getLogger } from '@logtape/logtape';

// a wait this long means that a loop has failed many times in a row
const REPORT_DELAY_MS = 60_000;

interface Loop {
  readonly name: string;

  // answers how long to wait before the next pass, which grows while the passes fail
  readonly next: () => number | Promise<number>;
  readonly reportError: (error: unknown) => void;
}

export function startLoop(loop: Loop) {
  let stopped = false;
  let reported = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;

  const report = (error: unknown) => {
    getLogger(['vers', 'features']).error('Report reader failed', { loop: loop.name, error });

    if (!reported) {
      loop.reportError(error);
    }

    reported = true;
  };

  const run = async () => {
    let delay = 1000;

    try {
      delay = await loop.next();

      if (delay >= REPORT_DELAY_MS) {
        report(new Error(`Reading the game's reports keeps failing: ${loop.name}`));
      } else {
        reported = false;
      }
    } catch (error) {
      report(error);
    }

    if (!stopped) {
      timer = setTimeout(start, delay);
    }
  };

  const start = () => {
    active = run();
  };

  start();

  return async () => {
    stopped = true;

    clearTimeout(timer);

    await active;
  };
}
