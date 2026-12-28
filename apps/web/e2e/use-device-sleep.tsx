import { Button } from '@vers/design-system';
import { useMemo, useState } from 'react';

export function useDeviceSleep(stop: () => Promise<void>, restart: () => Promise<void>) {
  const pause = useMemo(() => createPause(), []);
  const [asleep, setAsleep] = useState(false);

  return {
    check: () => pause.check(stop, restart, setAsleep),
    control: (
      <Button
        onClick={() => {
          if (asleep) {
            pause.wake();
          } else {
            pause.request();
          }
        }}
      >
        {asleep ? 'Wake device' : 'Sleep device'}
      </Button>
    ),
  };
}

function createPause() {
  let requested = false;
  let wake: (() => void) | undefined;

  return {
    request() {
      requested = true;
    },
    wake() {
      wake?.();
    },
    async check(
      stop: () => Promise<void>,
      restart: () => Promise<void>,
      show: (value: boolean) => void,
    ) {
      if (!requested) {
        return 0;
      }

      await stop();

      const start = performance.now();

      show(true);

      await new Promise<void>((resolve) => {
        wake = resolve;
      });

      requested = false;
      wake = undefined;

      show(false);

      await restart();

      return Math.floor(performance.now() - start);
    },
  };
}
