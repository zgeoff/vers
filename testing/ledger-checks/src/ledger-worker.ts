import { gameShape } from '@vers/game-tables';
import { openFile } from '@vers/sqlite';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { runStoredCases } from './run-stored-cases';
import { runStoredSeed } from './run-stored-seed';

const files = await openBrowserFiles(`ledger-${crypto.randomUUID()}`);

try {
  const name = 'game.db';
  const initial = openFile(files.open(name), gameShape);

  if (initial.kind !== 'opened') {
    throw new Error(initial.kind);
  }

  const empty = files.readBytes(name);

  initial.file.close();

  const open = () => {
    files.writeBytes(name, empty);

    return files.open(name);
  };

  const cases = await runStoredCases(open);

  let batches = 0;
  let completed = 0;
  let sales = 0;

  for (let seed = 1; seed <= 100; seed++) {
    const opened = openFile(open(), gameShape);

    if (opened.kind !== 'opened') {
      throw new Error(opened.kind);
    }

    try {
      const result = await runStoredSeed(opened.file, seed);

      batches += result.batches;
      completed += result.completed;
      sales += result.sales;
    } finally {
      opened.file.close();
    }
  }

  if (cases !== 119 || batches !== 10_000 || completed < 1500 || sales === 0) {
    throw new Error('Incomplete ledger trial');
  }

  postMessage({ cases, batches, completed, sales });
} finally {
  files.close();
}
