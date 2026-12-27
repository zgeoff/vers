import { featuresShape } from '@vers/features-tables';
import { openFile } from '@vers/sqlite';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { checkFileShapes } from './check-file-shapes';
import { runSQLiteSuite } from './run-sqlite-suite';

const folder = `contract-${crypto.randomUUID()}`;

const shapes = await openBrowserFiles(`${folder}/shapes`);

try {
  checkFileShapes(shapes.open);
} finally {
  shapes.close();
}

const files = await openBrowserFiles(`${folder}/suite`);

try {
  const name = 'game.db';
  const answer = runSQLiteSuite(() => files.open(name));
  const source = files.open('features.db');
  const opened = openFile(source, featuresShape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  const bytes = files.readBytes('features.db');

  opened.file.close();
  files.writeBytes('copy.db', bytes);

  const copy = openFile(files.open('copy.db'), featuresShape);

  if (copy.kind !== 'opened' || copy.file.processNumber !== 2) {
    throw new Error('Checkpoint missing');
  }

  copy.file.close();

  postMessage(answer);
} finally {
  files.close();
}
