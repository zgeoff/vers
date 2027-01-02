import type { ContentDocument } from '@vers/rules';
import type { ShownContent } from './types';

// What a screen reads of the content. An open fight on an older version decides what the avatar can
// choose, and not what it starts next. The player can own things that only the newer content names, so
// it adds their titles.
export function buildShownContent(content: ContentDocument, next: ContentDocument): ShownContent {
  const titles = buildTitles(content);
  const stats = content.stats;
  const effects = content.effects;

  return {
    contentVersion: content.contentVersion,
    activities: next.activities.map((activity) => ({
      activityID: activity.id,
      title: activity.title,
      stages: activity.stages.length,
    })),
    titles: [
      ...titles,
      ...buildTitles(next).filter(
        (added) => !titles.some((known) => known.kind === added.kind && known.name === added.name),
      ),
    ],
    stats: [
      ...stats,
      ...next.stats.filter((added) => !stats.some((known) => known.name === added.name)),
    ].map((stat) => ({ stat: stat.name, title: stat.title, unit: stat.unit })),
    effects: [
      ...effects,
      ...next.effects.filter((added) => !effects.some((known) => known.id === added.id)),
    ].map((effect) => ({ effectID: effect.id, title: effect.title, kind: effect.kind })),
    skills: content.gear.skills.map((skill) => ({
      skillID: skill.id,
      title: skill.title,
      leastMilli: skill.leastMilli,
      mostMilli: skill.mostMilli,
      attackMs: skill.attackMs,
    })),
    slots: content.gear.slots.map((slot) => ({
      slot: slot.id,
      title: slot.title,
      takes: slot.takes,
    })),
  };
}

function buildTitles(content: ContentDocument): ShownContent['titles'] {
  const items = content.items;

  return [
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
    ...items.crafts.map((craft) => ({
      kind: 'craft' as const,
      name: craft.name,
      title: craft.title,
    })),
    ...content.counted.map((thing) => ({
      kind: 'counted' as const,
      name: thing.name,
      title: thing.title,
    })),
  ];
}
