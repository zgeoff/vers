import { expect, onTestFinished, test } from 'bun:test';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openProgramHome } from './open-program-home';

test('it leaves the whole old sign-in to a program that opened the file before a sign-out', async () => {
  const home = openProgramHome('unused', new URL('http://127.0.0.1'));

  onTestFinished(() => home.stop());

  await home.signInAs('mira');

  const path = join(home.folder ?? '', 'session.json');
  const before = readFileSync(path, 'utf8');
  const reader = openSync(path, 'r');

  onTestFinished(() => {
    closeSync(reader);
  });

  await home.signInAs(null);

  expect({ open: readFileSync(reader, 'utf8'), next: readFileSync(path, 'utf8') }).toStrictEqual({
    open: before,
    next: 'null',
  });
});
