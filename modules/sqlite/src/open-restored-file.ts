import { openFile } from './open-file';
import type { Engine, FileShape, OpenedFile } from './types';
import { withTransaction } from './with-transaction';

interface CopyTimes {
  readonly copiedAtMs: number;
  readonly lostMs: number;
}

export function openRestoredFile(engine: Engine, shape: FileShape, times: CopyTimes): OpenedFile {
  const opened = openFile(engine, shape);
  const onRestore = shape.onRestore;

  if (opened.kind !== 'opened' || onRestore === null) {
    return opened;
  }

  try {
    withTransaction(engine, () => {
      onRestore(engine.all, times.copiedAtMs, times.lostMs);
    });

    return opened;
  } catch (error) {
    engine.close();
    throw error;
  }
}
