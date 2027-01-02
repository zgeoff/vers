import type { Play, PlayTrouble } from '@vers/game-client/game';

interface Trouble extends Pick<Play['trouble'], 'read' | 'subscribe'> {
  readonly write: (next: PlayTrouble | null) => void;
}

// why the page can't play, as its worker last said it
export function createTrouble(): Trouble {
  const listeners = new Set<() => void>();

  let trouble: PlayTrouble | null = null;

  return {
    read: () => trouble,
    subscribe: (onChange) => {
      listeners.add(onChange);

      return () => {
        listeners.delete(onChange);
      };
    },
    write: (next) => {
      trouble = next;

      for (const tell of listeners) {
        tell();
      }
    },
  };
}
