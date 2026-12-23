import type { ContentDocument } from '@vers/contract-activity';
import type { Outbox } from '../submission/outbox';
import type { ActivityServiceClient } from '../submission/types';

export async function loadContentDocument(
  client: Pick<ActivityServiceClient, 'getContentDocument'>,
  outbox: Pick<Outbox, 'readCachedContentDocument' | 'writeContentDocumentCache'>,
  contentVersion: string,
  signal?: AbortSignal,
): Promise<ContentDocument> {
  const cached = await outbox.readCachedContentDocument(contentVersion);

  if (cached !== undefined) {
    return cached;
  }

  const callOptions = signal === undefined ? undefined : { signal };

  const document = await client.getContentDocument({ contentVersion }, callOptions);

  await outbox.writeContentDocumentCache(document);

  return document;
}
