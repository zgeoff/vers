interface Queue {
  readonly enqueue: <T>(task: () => Promise<T>) => Promise<T>;

  // resolves once every task so far has ended
  readonly settle: () => Promise<void>;
}

// Runs one task at a time, in the order they came. A task that fails holds up none after it.
export function createQueue(): Queue {
  let tail = Promise.resolve();

  return {
    enqueue: async (task) => {
      const previous = tail;
      const gate = Promise.withResolvers<void>();

      tail = gate.promise;

      await previous;

      try {
        return await task();
      } finally {
        gate.resolve();
      }
    },
    settle: () => tail,
  };
}
