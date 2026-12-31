import { expect, test } from 'bun:test';
import { createORPCClient } from '@orpc/client';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import { buildRPCLink } from '@vers/contract-base';
import { resolveServiceURL } from '@vers/mock-services';
import * as db from '@vers/mock-services/db';
import { createIndexedDBOutbox } from '../submission/create-indexeddb-outbox';
import type { ActivityServiceClient } from '../submission/types';
import { loadContentDocument } from './load-content-document';
import { readCachedContentDocument } from './read-cached-content-document';
import { writeContentDocumentCache } from './write-content-document-cache';

function setupTest() {
  const client: ActivityServiceClient = createORPCClient(
    buildRPCLink({ fetch, origin: resolveServiceURL('activity'), url: '/rpc' }),
  );

  return { client };
}

test('it returns a cached document without dispatching a fetch', async () => {
  const cached = createMockContentDocument();

  await writeContentDocumentCache(cached);

  const client: Pick<ActivityServiceClient, 'getContentDocument'> = {
    getContentDocument: () => {
      throw new Error('a cache hit must never dispatch a fetch');
    },
  };

  const document = await loadContentDocument(
    client,
    createIndexedDBOutbox(),
    cached.contentVersion,
  );

  expect(document).toStrictEqual(cached);
});

test('it fetches and persists a document on a cache miss', async () => {
  const ctx = setupTest();

  const published = await db.contentDocumentCollection.create({});

  const document = await loadContentDocument(
    ctx.client,
    createIndexedDBOutbox(),
    published.contentVersion,
  );

  expect(document.contentVersion).toBe(published.contentVersion);

  const nowCached = await readCachedContentDocument(published.contentVersion);

  expect(nowCached).toStrictEqual(document);
});

test('it propagates NOT_FOUND for an unpublished version', async () => {
  const ctx = setupTest();

  await expect(
    loadContentDocument(ctx.client, createIndexedDBOutbox(), 'not-a-real-version'),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
