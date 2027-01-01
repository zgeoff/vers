import type { ContentDocument } from '@vers/rules';
import type { ShownContent } from './types';

// What a screen reads of the content: the title of each thing that a frame or a reward names, what
// the avatar can choose, and what it can start next. An open fight on an older version decides the
// choices, and not the next start.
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
      ...items.affixes.map((affix) => ({
        kind: 'affix' as const,
        name: affix.name,
        title: affix.title,
      })),
      ...content.counted.map((thing) => ({
        kind: 'counted' as const,
        name: thing.name,
        title: thing.title,
      })),
    ],
    stats: content.stats.map((stat) => ({ stat: stat.name, title: stat.title, unit: stat.unit })),
    skills: content.gear.skills.map((skill) => ({
      skillID: skill.id,
      title: skill.title,
      damageMilli: skill.damageMilli,
      attackMs: skill.attackMs,
    })),
    slots: content.gear.slots.map((slot) => ({
      slot: slot.id,
      title: slot.title,
      takes: slot.takes,
    })),
  };
}
