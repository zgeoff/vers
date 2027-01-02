import { pickTitle } from '../live/items/pick-title';
import type { ContentWords } from '../live/items/types';
import type { Recipe } from './types';

export function formatPrice(price: Recipe['price'], titles: ContentWords['titles']): string {
  return price
    .map(
      (count) => `${count.amount.toLocaleString('en')} ${pickTitle(titles, 'counted', count.name)}`,
    )
    .join(' and ');
}
