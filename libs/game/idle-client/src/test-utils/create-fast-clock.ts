export interface FastClock {
  // resolves once the loop that reads this clock starts its next frame, so the one before has ended
  readonly waitForFrame: () => Promise<void>;
  readonly jump: (deltaMs: number) => void;

  readonly now: () => number;
}

export function createFastClock(): FastClock {
  let value = 0;
  let pendingJumpMs = 0;
  let waiting: Array<() => void> = [];

  return {
    waitForFrame: () =>
      new Promise((resolve) => {
        waiting.push(resolve);
      }),
    jump: (deltaMs) => {
      pendingJumpMs = deltaMs;
    },
    now: () => {
      value += pendingJumpMs;
      pendingJumpMs = 0;

      const resolvers = waiting;

      waiting = [];

      for (const resolve of resolvers) {
        resolve();
      }

      return value;
    },
  };
}
