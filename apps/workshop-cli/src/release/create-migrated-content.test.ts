import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRouterClient } from '@orpc/server';
import { isContentDocument } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import { startWorkshop } from '../start-workshop';
import { createMigratedContent } from './create-migrated-content';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-migrated-content-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  return { folder };
}

test('it passes content that lacks what the migrations of this release add', async () => {
  const ctx = setupTest();

  const local = await startWorkshop({ folder: ctx.folder });

  const workshop = createRouterClient(local.router).content;

  const pulled = await workshop.pull({});

  // as an older release wrote it
  const old = Object.fromEntries(Object.entries(pulled).filter((entry) => entry[0] !== 'gear'));

  invariant(isContentDocument(old));

  const migrated = createMigratedContent({
    readLive: () => Promise.reject(new Error('Unexpected call')),
    publishContent: () => Promise.reject(new Error('Unexpected call')),
    readContent: () => Promise.resolve({ kind: 'found', content: old }),
  });

  const live = await migrated.readContent(null);

  invariant(live.kind === 'found');

  const before = await workshop.check({ content: { ...old } });
  const after = await workshop.check({ content: { ...live.content } });

  expect({ before: before.failures.length, after: after.failures }).toStrictEqual({
    before: 1,
    after: [],
  });
});
