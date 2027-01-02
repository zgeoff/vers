import type { ContentDocument } from '../../types';
import { buildContent } from './build-content';

// The shared chains' content with what the features pay and ask for. Each wolf gives its head to an
// avatar on the hunt.
export function buildGoldContent(): ContentDocument {
  const content = buildContent();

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
