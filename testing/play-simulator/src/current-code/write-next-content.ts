import {
  createContentVersion,
  readContentDocument,
  readCurrentContentVersion,
} from '@vers/content-registry';
import { ContentDocumentSchema } from '@vers/contract-activity';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';

// New rules pay more for each enemy, and draw loot from the same tables in another order.
export async function writeNextContent(db: Kysely<DB>): Promise<void> {
  const currentVersion = await readCurrentContentVersion(db);

  invariant(currentVersion !== undefined, 'the migrations publish the first rules');

  const document = await readContentDocument(db, currentVersion);

  invariant(document, 'the current rules always have a document');

  const contentVersion = String(Number(currentVersion) + 1);

  const nextDocument = ContentDocumentSchema.parse({
    contentVersion,
    encounter: {
      ...document.encounter,
      archetypes: document.encounter.archetypes.map((archetype) => ({
        ...archetype,
        baseXP: archetype.baseXP * 2,
      })),
      contentVersion,
    },
    loot: {
      ...document.loot,
      affixes: document.loot.affixes.toReversed(),
      bases: document.loot.bases.toReversed(),
      contentVersion,
      rarities: document.loot.rarities.toReversed(),
    },
  });

  await createContentVersion(db, nextDocument);
}
