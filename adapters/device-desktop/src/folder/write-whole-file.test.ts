import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { writeWholeFile } from './write-whole-file';

function setupTest() {
  return { path: join(createTempDir('vers-file').path, 'saved.json') };
}

test('it puts the text in place of the old one', () => {
  const ctx = setupTest();

  writeFileSync(ctx.path, 'a much longer old text');
  writeWholeFile(ctx.path, 'new');

  expect(readFileSync(ctx.path, 'utf8')).toBe('new');
});

test('it keeps the file from every other user of the computer', () => {
  const ctx = setupTest();

  writeWholeFile(ctx.path, 'secret');

  // the last nine bits are the rights
  expect(statSync(ctx.path).mode % 0o1000).toBe(0o600);
});

test('it leaves the old file whole when the new one has no room', () => {
  const ctx = setupTest();

  writeFileSync(ctx.path, 'old');

  // nothing can be written where a folder stands
  mkdirSync(`${ctx.path}.draft`);

  expect(() => {
    writeWholeFile(ctx.path, 'new');
  }).toThrow();

  expect(readFileSync(ctx.path, 'utf8')).toBe('old');
});
