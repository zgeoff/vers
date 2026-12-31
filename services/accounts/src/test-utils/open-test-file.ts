import { openFile } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { accountsShape } from '../tables';

export function openTestFile(path = ':memory:'): SQLiteFile {
  const opened = openFile(openBunEngine(path), accountsShape);

  invariant(opened.kind === 'opened', `the file opens as accounts.db, not ${opened.kind}`);

  return opened.file;
}
