import { fileShapes, openFile } from '@vers/sqlite';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { runSQLiteSuite } from './run-sqlite-suite';

const files = await openBrowserFiles('contract');

try {
  const name = 'game.db';
  const answer = runSQLiteSuite(() => files.open(name));
  const source = files.open('features.db');
  const opened = openFile(source, fileShapes.features);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  const bytes = files.readBytes('features.db');

  opened.file.close();
  files.writeBytes('copy.db', bytes);

  const copy = openFile(files.open('copy.db'), fileShapes.features);

  if (copy.kind !== 'opened' || copy.file.processNumber !== 2) {
    throw new Error('Checkpoint missing');
  }

  copy.file.close();

  postMessage(answer);
} finally {
  files.close();
}
