import { expect, expectTypeOf, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReplacedError, StorageError, createQueries, openFile } from '@vers/sqlite';
import type { NotAPromise, Tx } from '@vers/sqlite';
import { openBunEngine } from './open-bun-engine';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'sqlite-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const path = join(directory, 'game.db');
  const queries = createQueries<{ process: { number: number } }>();

  const shape = {
    name: 'game.db',
    applicationID: 0x76670001,
    migrations: [],
    onRestore: null,
  } as const;

  return {
    path,
    shape,
    read: queries.selectFrom('process').selectAll(),
  };
}

test('it refuses an earlier writer after a second open', () => {
  const ctx = setupTest();
  const first = openFile(openBunEngine(ctx.path), ctx.shape);

  if (first.kind !== 'opened') {
    throw new Error('Expected open file');
  }

  onTestFinished(first.file.close);

  const second = openFile(openBunEngine(ctx.path), ctx.shape);

  if (second.kind !== 'opened') {
    throw new Error('Expected open file');
  }

  onTestFinished(second.file.close);

  expect(() => first.file.run(() => 0)).toThrow(ReplacedError);
  expect(second.file.processNumber).toBe(2);
});

test('it refuses nested work, escaped transactions and thenables', () => {
  const ctx = setupTest();
  const opened = openFile(openBunEngine(ctx.path), ctx.shape);

  if (opened.kind !== 'opened') {
    throw new Error('Expected open file');
  }

  const file = opened.file;

  onTestFinished(file.close);

  const escaped: Tx = file.run((tx) => tx);

  expect(() => escaped.all(ctx.read)).toThrow();
  expect(() => file.run(() => file.run(() => 1))).toThrow();

  expectTypeOf<NotAPromise<Promise<number>>>().toBeNever();

  expect(() => file.run<unknown>(() => Promise.resolve(1))).toThrow();
});

test.each([
  ['PRAGMA application_id=1', 'wrong-file'],
  ['CREATE TABLE sqliteX(value TEXT) STRICT', 'wrong-file'],
  ['CREATE TABLE other(value TEXT) STRICT', 'wrong-file'],
  ['PRAGMA user_version=8', 'wrong-file'],
] as const)('it refuses %s', (statement, kind) => {
  const ctx = setupTest();
  const engine = openBunEngine(ctx.path);

  engine.all(statement, []);

  expect(openFile(engine, ctx.shape).kind).toBe(kind);
});

test('it reports failure to open a file as a storage error', () => {
  const ctx = setupTest();

  expect(() => openBunEngine(join(ctx.path, 'missing.db'))).toThrow(StorageError);
});

test('it reports a future version on a file that belongs to this game', () => {
  const ctx = setupTest();
  const first = openFile(openBunEngine(ctx.path), ctx.shape);

  if (first.kind !== 'opened') {
    throw new Error('Expected open file');
  }

  first.file.close();

  const engine = openBunEngine(ctx.path);

  engine.all('PRAGMA user_version=8', []);

  expect(openFile(engine, ctx.shape)).toStrictEqual({ kind: 'newer', version: 8, newest: 0 });
});
