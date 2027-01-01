import type { ContentDocument } from '@vers/rules';
import type { ShownContent } from './types';

// What a screen reads of the content: the title of each thing that a frame or a reward names, and
// what the avatar can start next, which an open fight on an older version doesn't decide.
export function buildShownContent(content: ContentDocument, next: ContentDocument): ShownContent {
  const items = content.items;

  return {
    contentVersion: content.contentVersion,
    activityIDs: next.activities.map((activity) => activity.id),
    titles: [
      ...content.encounter.archetypes.map((enemy) => ({
        kind: 'enemy' as const,
        name: enemy.id,
        title: enemy.name,
      })),
      ...items.rarities.map((rarity) => ({
        kind: 'rarity' as const,
        name: rarity.name,
        title: rarity.title,
      })),
      ...items.bases.map((base) => ({ kind: 'base' as const, name: base.name, title: base.title })),
      ...content.counted.map((thing) => ({
        kind: 'counted' as const,
        name: thing.name,
        title: thing.title,
      })),
    ],
  };
}
