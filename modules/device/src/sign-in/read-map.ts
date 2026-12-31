import type { PlayPorts, Run } from '../types';

export async function readMap(
  ports: PlayPorts,
  run: Run,
  avatarID: string,
  lastStoredID: string | null,
) {
  const records = [];
  const clears: Array<string> = [];
  let afterID: string | null = null;

  do {
    const result: Awaited<ReturnType<PlayPorts['game']['readRecords']>> =
      await ports.game.readRecords({ avatarID, lastStoredID, afterID });

    if (
      result.kind !== 'answered' ||
      result.value.kind === 'moved' ||
      run.signal.aborted ||
      !run.writer.current()
    ) {
      return null;
    }

    for (const record of result.value.records) {
      records.push({ key: { ...record.key }, value: record.value });

      const value = record.value;

      if (
        record.key.kind === 'node' &&
        value !== null &&
        typeof value === 'object' &&
        'isCleared' in value &&
        value['isCleared'] === true
      ) {
        clears.push(record.key.id);
      }
    }

    afterID = result.value.nextID;
  } while (afterID !== null);

  return { records, clears };
}
