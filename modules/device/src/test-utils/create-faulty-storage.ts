import type { PlayRow, PlayStep, PlayStorage } from '../types';

export function createFaultyStorage(storage: PlayStorage) {
  let remaining: number | null = null;

  const breakRow = (row: PlayRow) => {
    if (remaining === null) {
      return row;
    }

    if (remaining > 0) {
      remaining--;

      return row;
    }

    remaining = null;

    // storage copies a row as it puts it, so this throws after the earlier puts were issued
    return Object.defineProperty({ ...row }, 'value', {
      enumerable: true,
      get: () => {
        throw new Error('disk full');
      },
    });
  };

  const watch = (step: PlayStep): PlayStep => ({
    scope: step.scope,
    decide: (rows) => {
      const change = step.decide(rows);

      return (
        change && {
          removes: change.removes,
          puts: change.puts.map((row) => breakRow(row)),
          next: change.next && watch(change.next),
        }
      );
    },
  });

  const faulty: PlayStorage = {
    read: storage.read,
    change: (step, canCommit) => storage.change(watch(step), canCommit),
  };

  return {
    storage: faulty,
    failPut: (index: number) => {
      remaining = index;
    },
  };
}
