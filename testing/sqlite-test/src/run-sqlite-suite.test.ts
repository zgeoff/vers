import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBunEngine } from '@vers/sqlite-bun';
import { checkFileShapes } from './check-file-shapes';
import { runSQLiteSuite } from './run-sqlite-suite';

test.each(['memory', 'disk'])('it meets the shared file contract in %s', (mode) => {
  const directory = mkdtempSync(join(tmpdir(), 'shared-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const path = mode === 'disk' ? join(directory, 'game.db') : ':memory:';

  expect(runSQLiteSuite(() => openBunEngine(path))).toBe('passed');

  checkFileShapes((name) => {
    const file = mode === 'disk' ? join(directory, `shape-${name}`) : ':memory:';

    return openBunEngine(file);
  });
});
