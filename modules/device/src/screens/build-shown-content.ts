import type { ContentDocument } from '@vers/rules';
import type { ShownContent } from './types';

// What a screen reads of the content: what an avatar can do, and the title of each thing that a
// frame or a reward names.
export function buildShownContent(content: ContentDocument): ShownContent {
  const items = content.items;

  return {
    contentVersion: content.contentVersion,
    activityIDs: content.activities.map((activity) => activity.id),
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
