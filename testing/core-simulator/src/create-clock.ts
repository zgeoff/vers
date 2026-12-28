export function createClock(start: number) {
  let now = start;

  const timers = new Set<{ at: number; fire: () => void }>();

  const schedule = (fire: () => void, delay: number) => {
    const timer = { at: now + Math.max(0, delay), fire };

    timers.add(timer);

    return () => {
      timers.delete(timer);
    };
  };

  // A suspended tab sees elapsed time on resume, after service timers have run.
  const wakes = new Set<{ at: number; fire: () => void }>();

  const scheduleWake = (fire: () => void, delay: number) => {
    const wake = { at: now + delay, fire };

    wakes.add(wake);

    return () => {
      wakes.delete(wake);
    };
  };

  const resume = () => {
    for (const wake of wakes) {
      if (wake.at <= now && wakes.delete(wake)) {
        wake.fire();
      }
    }
  };

  const endTime = (delta: number) => {
    const end = now + delta;

    if (!Number.isSafeInteger(end) || end < now) {
      throw new RangeError('Invalid simulated time');
    }

    return end;
  };

  const fireNext = (end: number) => {
    let next: { at: number; fire: () => void } | undefined;

    for (const timer of timers) {
      if (timer.at <= end && (!next || timer.at < next.at)) {
        next = timer;
      }
    }

    if (!next) {
      now = end;

      return false;
    }

    timers.delete(next);

    now = next.at;

    next.fire();

    return true;
  };

  const jump = (delta: number) => {
    const end = endTime(delta);

    while (fireNext(end)) {
      // A direct test jump runs only synchronous callbacks.
    }

    resume();
  };

  const advance = async (delta: number) => {
    const end = endTime(delta);

    while (fireNext(end)) {
      // Let promise continuations register retries before choosing the next deadline.
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    }

    resume();
  };

  const startTimers = () => {
    const due = new Map<() => void, number>();

    let stopped = false;

    const stop = () => {
      stopped = true;

      for (const cancel of due.keys()) {
        cancel();
      }

      due.clear();
    };

    return {
      stop,
      schedule: (fire: () => void, delay: number) => {
        if (stopped) {
          return () => {};
        }

        const cancel = schedule(() => {
          due.delete(cancel);

          fire();
        }, delay);

        due.set(cancel, now + delay);

        return () => {
          due.delete(cancel);

          cancel();
        };
      },
      advanceRetry: () => {
        if (due.size === 0) {
          return false;
        }

        jump(Math.min(...due.values()) - now);

        return true;
      },
    };
  };

  return {
    now: () => now,
    advance,
    jump,
    startTimers,
    scheduleWake,
    schedule,
    sleep: (delay: number) =>
      new Promise<void>((resolve) => {
        schedule(resolve, delay);
      }),
  };
}
