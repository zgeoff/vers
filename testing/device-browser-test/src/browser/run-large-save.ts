import { openBrowserPlayStore } from '@vers/device-browser';
import type { FailedSave } from '../types';
import { buildSignIn } from './build-sign-in';
import { readDatabase } from './read-database';

export async function runLargeSave(name: string, characters: number): Promise<FailedSave> {
  const opened = await openBrowserPlayStore(name, () => {});
  const before = await readDatabase(name);
  const answer = await opened.store.writeSignIn(buildSignIn(2, 'x'.repeat(characters)));
  const after = await readDatabase(name);

  opened.close();

  return { before, answer: answer.kind, after };
}
