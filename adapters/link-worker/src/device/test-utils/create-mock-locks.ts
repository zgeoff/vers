interface Held {
  readonly freed: Promise<void>;
}

// The browser's locks as two sides of a link see them. A side that dies frees all of its own.
export function createMockLocks() {
  const held = new Map<string, Held>();

  return {
    readHeld: () => [...held.keys()],
    openClient: () => {
      const dead = Promise.withResolvers<void>();

      return {
        kill: () => {
          dead.resolve();
        },
        request: async (name: string, run: () => Promise<void>) => {
          await held.get(name)?.freed;

          const done = Promise.withResolvers<void>();

          held.set(name, { freed: Promise.race([done.promise, dead.promise]) });

          await run();

          held.delete(name);
          done.resolve();
        },
      };
    },
  };
}
