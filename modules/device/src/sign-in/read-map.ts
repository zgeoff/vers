import type { PlayerCalls } from '@vers/play/contract';
import { readAnswer } from '../delivery/read-answer';
import type { PlayPorts, Run } from '../types';

type RecordsPage = Awaited<ReturnType<PlayerCalls['readRecords']>>;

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
    const page: RecordsPage | null = await readAnswer(
      run,
      ports.game.readRecords({ avatarID, lastStoredID, afterID }),
    );

    if (!page || page.kind === 'moved' || run.signal.aborted || !run.writer.current()) {
      return null;
    }

    for (const record of page.records) {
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

    afterID = page.nextID;
  } while (afterID !== null);

  return { records, clears };
}
