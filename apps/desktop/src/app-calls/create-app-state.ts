import type { AppState } from './app-contract';

interface SharedState {
  readonly write: (change: Partial<AppState>) => void;

  // the state now, and again after each change, until the signal aborts
  readonly watch: (signal?: AbortSignal) => AsyncGenerator<AppState>;
}

export function createAppState(first: AppState): SharedState {
  let state = first;
  let changed = Promise.withResolvers<boolean>();

  return {
    write: (change) => {
      const told = changed;

      state = { ...state, ...change };
      changed = Promise.withResolvers();

      told.resolve(true);
    },
    watch: async function* watch(signal) {
      const ended = Promise.withResolvers<boolean>();

      signal?.addEventListener('abort', () => {
        ended.resolve(false);
      });

      let isOpen = signal?.aborted !== true;

      while (isOpen) {
        // taken first, so a change while the reader is busy still counts
        const next = changed.promise;

        yield state;

        isOpen = await Promise.race([ended.promise, next]);
      }
    },
  };
}
