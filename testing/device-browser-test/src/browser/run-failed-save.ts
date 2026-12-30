import { openBrowserPlayStore } from '@vers/device-browser';
import type { FailedSave, PutFault } from '../types';
import { buildSignIn } from './build-sign-in';
import { failPut } from './fail-put';
import { readDatabase } from './read-database';

export async function runFailedSave(fault: PutFault, index: number): Promise<FailedSave> {
  const name = `failed-save-${crypto.randomUUID()}`;

  const opened = await openBrowserPlayStore(name, () => {});

  await opened.store.writeSignIn(buildSignIn(1));

  const before = await readDatabase(name);

  failPut(index, fault);

  const answer = await opened.store.writeSignIn(buildSignIn(2));
  const after = await readDatabase(name);

  opened.close();

  return { before, answer: answer.kind, after };
}
