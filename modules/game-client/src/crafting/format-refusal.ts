import { formatStuckItem } from '../live/items/format-stuck-item';
import { pickTitle } from '../live/items/pick-title';
import type { ContentWords, Goods } from '../live/items/types';
import type { CraftChoice } from './types';

// Why the game would refuse this craft, or null. The game checks it too, but only once the player
// has agreed.
export function formatRefusal(
  choice: CraftChoice,
  counts: Goods['account']['counts'],
  titles: ContentWords['titles'],
): string | null {
  const name = choice.item.name;

  if (!choice.hasRoom) {
    return `${name} has no room for another line.`;
  }

  if (choice.adds.length === 0) {
    return `${name} already has every kind of line that ${choice.recipe.title} adds.`;
  }

  if (choice.item.state === 'in-use') {
    return formatStuckItem(
      { kind: 'refused', why: 'held' },
      { name, verb: 'change', unchanged: '' },
    );
  }

  if (choice.item.state === 'worn') {
    return `You are wearing ${name}. Take it off on the Avatar page to change it.`;
  }

  if (choice.item.state === 'ready') {
    return `${name} is kept ready offline. Release it on the Avatar page to change it.`;
  }

  const missing = choice.recipe.price.filter(
    (cost) => (counts.find((count) => count.name === cost.name)?.amount ?? 0) < cost.amount,
  );

  return missing.length === 0
    ? null
    : `You have too little ${missing.map((cost) => pickTitle(titles, 'counted', cost.name)).join(' and ')}.`;
}
