import { openFile } from '@vers/sqlite';
import type { FileShape } from '@vers/sqlite';
import type { BrowserFiles } from '@vers/sqlite-browser';

export function startFile(files: BrowserFiles, shape: FileShape) {
  const opened = openFile(files.open(shape.name), shape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  return opened.file;
}
