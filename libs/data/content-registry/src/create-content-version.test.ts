import { expect, test } from 'bun:test';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import type { DB } from '@vers/db';
import { createTestDB } from '@vers/service-test-utils/bun';
import type { Kysely } from 'kysely';
import { createContentVersion } from './create-content-version';
import { readContentDocument } from './read-content-document';
import { readCurrentContentVersion } from './read-current-content-version';

async function setupTest(): Promise<{ db: Kysely<DB> } & AsyncDisposable> {
  const db = await createTestDB({ isolation: 'schema' });

  return { db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it publishes a document and moves the current pointer to it', async () => {
  await using ctx = await setupTest();

  const document = createMockContentDocument();

  await createContentVersion(ctx.db, document);

  await expect(readContentDocument(ctx.db, document.contentVersion)).resolves.toStrictEqual(
    document,
  );

  await expect(readCurrentContentVersion(ctx.db)).resolves.toBe(document.contentVersion);
});

test('it rejects a duplicate contentVersion and leaves the pointer untouched', async () => {
  await using ctx = await setupTest();

  const first = createMockContentDocument({ contentVersion: '31000' });
  const second = createMockContentDocument({ contentVersion: '31001' });

  await createContentVersion(ctx.db, first);
  await createContentVersion(ctx.db, second);

  await expect(createContentVersion(ctx.db, first)).rejects.toThrow();
  await expect(readCurrentContentVersion(ctx.db)).resolves.toBe('31001');
});
