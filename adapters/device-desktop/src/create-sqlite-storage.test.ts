import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPlayStore } from '@vers/device/storage';
import { collectStoreCases } from '@vers/device/test-utils/collect-store-cases';
import { openBunEngine } from '@vers/sqlite-bun';
import { createSQLiteStorage } from './create-sqlite-storage';
import { playShape } from './play-shape';
import type { PlayEngine } from './types';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'play-'));
  let failAfter: number | null = null;

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const created = openBunEngine(join(folder, 'play.db'));

  for (const migration of playShape.migrations) {
    migration.up(created.all);
  }

  created.close();

  const failPuts = (engine: PlayEngine): PlayEngine => ({
    all: (sql, values) => {
      if (sql.startsWith('INSERT') && failAfter !== null) {
        failAfter -= 1;

        if (failAfter < 0) {
          failAfter = null;
          throw new Error('disk full');
        }
      }

      return engine.all(sql, values);
    },
  });

  return {
    failPut: (index: number) => {
      failAfter = index;
    },
    open: (playFormat?: number) => {
      const engine = openBunEngine(join(folder, 'play.db'));

      onTestFinished(engine.close);

      const storage = createSQLiteStorage(failPuts(engine));

      return Promise.resolve(createPlayStore(storage, playFormat));
    },
  };
}

test.each([...collectStoreCases()])('#createSQLiteStorage $name', async (storeCase) => {
  const ctx = setupTest();

  await storeCase.run({ expect, open: ctx.open, reopen: ctx.open, failPut: ctx.failPut });
});
