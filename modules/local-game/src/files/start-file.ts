import { openFile } from '@vers/sqlite';
import type { FileShape } from '@vers/sqlite';
import type { Files } from '../types';

export function startFile(files: Files, shape: FileShape) {
  const opened = openFile(files.open(shape.name), shape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  return opened.file;
}
