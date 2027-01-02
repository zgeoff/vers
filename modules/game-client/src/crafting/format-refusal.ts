import type { ContentWords, Goods } from '../live/items/types';
import { formatPrice } from './format-price';
import type { CraftChoice } from './types';

// Why the game would refuse this craft, or null. The game checks it too, but only once the player
// has agreed.
export function formatRefusal(
  choice: CraftChoice,
  counts: Goods['account']['counts'],
  titles: ContentWords['titles'],
): string | null {
  const name = choice.item.name;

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
    : `${choice.recipe.title} costs ${formatPrice(missing, titles)}, and you have less.`;
}
