import { openFile } from '@vers/sqlite';
import type { Engine, FileShape } from '@vers/sqlite';

interface Files {
  readonly open: (name: string) => Engine;
}

export function startFile(files: Files, shape: FileShape) {
  const opened = openFile(files.open(shape.name), shape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  return opened.file;
}
