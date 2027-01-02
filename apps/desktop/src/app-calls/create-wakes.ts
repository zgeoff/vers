interface Wakes {
  readonly subscribe: (onWake: () => void) => () => void;
  readonly wake: () => void;
}

// Wakes the device when the page says that the connection is back, because Bun hears of none.
export function createWakes(): Wakes {
  const listeners = new Set<() => void>();

  return {
    subscribe: (onWake) => {
      listeners.add(onWake);

      return () => {
        listeners.delete(onWake);
      };
    },
    wake: () => {
      for (const tell of listeners) {
        tell();
      }
    },
  };
}
