import { fileShapes, openFile } from '@vers/sqlite';
import { openBrowserFiles } from '@vers/sqlite-browser';

export async function startFile(service: 'game' | 'features') {
  const files = await openBrowserFiles(`foundation/${service}`);

  const shape = fileShapes[service];
  const opened = openFile(files.open(shape.name), shape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  return opened.file;
}
