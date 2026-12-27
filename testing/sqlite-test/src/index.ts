import { featuresShape } from '@vers/features-tables';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';

export function openTestFile() {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, featuresShape);

  if (opened.kind !== 'opened') {
    throw new Error('Cannot open memory file');
  }

  return { file: opened.file, engine };
}
