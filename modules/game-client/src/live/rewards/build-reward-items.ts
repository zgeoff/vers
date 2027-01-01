import type { ItemWords } from '../../items';
import { buildItemWords } from '../items/build-item-words';
import { pickTitle } from '../items/pick-title';
import type { ContentWords } from '../items/types';
import type { PaidReward } from './types';

// a reward as the panels list it: each item, then each counted thing
export function buildRewardItems(
  reward: Pick<PaidReward, 'counts' | 'items'>,
  words: ContentWords,
): ReadonlyArray<ItemWords> {
  const counts = reward.counts.map((count) => ({
    id: count.name,
    name: `${count.amount} × ${pickTitle(words.titles, 'counted', count.name)}`,
    lines: [],
  }));

  return [...reward.items.map((item) => buildItemWords(item, words)), ...counts];
}
