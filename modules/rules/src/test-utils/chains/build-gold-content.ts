import { soloFeatureNames } from '../../features.generated';
import type { ContentDocument } from '../../types';
import { buildContent } from './build-content';

// The shared chains' content with what the features pay and ask for. Each feature that may have
// recipes gets one, whose price every wolf can drop. Each wolf gives its head to an avatar on the
// hunt.
export function buildGoldContent(): ContentDocument {
  const content = buildContent();

  const crafts = soloFeatureNames.map((feature) => ({
    name: `${feature}/sharpen`,
    title: 'Sharpen',
    fits: ['sword', 'body-armour'],
    price: [{ name: 'wolf-claw', amount: 1 }],
    change: { kind: 'add' as const, affixes: ['keen', 'sturdy'] },
  }));

  const head = {
    kind: 'count' as const,
    name: 'wolf-head',
    chance: 1_000_000,
    least: 1,
    most: 1,
    needs: 'wolf-hunt',
  };

  return {
    ...content,
    items: { ...content.items, crafts },
    contentVersion: 'gold',
    counted: [
      ...content.counted,
      { name: 'gold', title: 'Gold', trades: true, most: 1_000_000_000_000 },
      { name: 'wolf-head', title: 'Wolf head', trades: false, most: 1 },
      { name: 'wolf-hunt', title: 'Wolf hunt', trades: false, most: 1 },
    ],
    drops: content.drops.map((enemy) => ({
      enemy: enemy.enemy,
      gives: [...enemy.gives, head],
    })),
  };
}
