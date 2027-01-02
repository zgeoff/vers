import type { GameParts } from '@vers/game-client/game';

type Copy = ReturnType<GameParts['copy']['read']>;

interface AppCopy extends Pick<GameParts['copy'], 'read' | 'subscribe'> {
  readonly write: (hasUpdate: boolean) => void;
}

// What the page says of the app's own build. The app holds the whole game, so it always opens with
// no connection.
export function createCopy(): AppCopy {
  const listeners = new Set<() => void>();

  let copy: Copy = { isSaved: true, hasUpdate: false };

  return {
    read: () => copy,
    subscribe: (onChange) => {
      listeners.add(onChange);

      return () => {
        listeners.delete(onChange);
      };
    },
    write: (hasUpdate) => {
      if (hasUpdate === copy.hasUpdate) {
        return;
      }

      copy = { isSaved: true, hasUpdate };

      for (const tell of listeners) {
        tell();
      }
    },
  };
}
