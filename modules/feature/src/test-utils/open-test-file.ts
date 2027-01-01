import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { featuresShape } from '../tables';

export function openTestFile(path = ':memory:') {
  const engine = openBunEngine(path);
  const opened = openFile(engine, featuresShape);

  if (opened.kind !== 'opened') {
    throw new Error('Cannot open memory file');
  }

  return { file: opened.file, engine };
}
