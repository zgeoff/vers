import { toSettledResult } from '@zgeoff/std';

interface SettingsStorage extends Pick<Storage, 'getItem' | 'removeItem' | 'setItem'> {
  // answers once the program has every change
  readonly flush: () => Promise<void>;
}

type WriteSetting = (key: string, value: string | null) => Promise<unknown>;

// Stands in for a browser's storage, which answers at once. The program keeps the settings, and gets
// the changes in their order.
export function createSettingsStorage(
  settings: Readonly<Record<string, string>>,
  writeSetting: WriteSetting,
): SettingsStorage {
  const saved = new Map(Object.entries(settings));

  let writing: Promise<unknown> = Promise.resolve();

  const write = (key: string, value: string | null) => {
    const previous = writing;

    writing = (async () => {
      await previous;

      // a setting that the disk has no room for keeps back no later one, and the program reports it
      await toSettledResult(writeSetting(key, value));
    })();
  };

  return {
    getItem: (key) => saved.get(key) ?? null,
    removeItem: (key) => {
      saved.delete(key);

      write(key, null);
    },
    setItem: (key, value) => {
      if (saved.get(key) !== value) {
        saved.set(key, value);

        write(key, value);
      }
    },
    flush: async () => {
      await writing;
    },
  };
}
