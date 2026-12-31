import type { DeviceOutputs } from '@vers/device-contract';
import type { Reward } from './use-fight-reward';

type Titles = NonNullable<DeviceOutputs['readContent']>['titles'];

interface RewardItem {
  readonly id: string;
  readonly name: string;
  readonly affixes: ReadonlyArray<{ readonly id: string; readonly text: string }>;
}

// a reward as the panels list it: each item by its rarity and base, then each counted thing
export function buildRewardItems(reward: Reward, titles: Titles): ReadonlyArray<RewardItem> {
  const pickTitle = (kind: Titles[number]['kind'], name: string) =>
    titles.find((title) => title.kind === kind && title.name === name)?.title ?? name;

  const items = reward.items.map((item) => ({
    id: item.id,
    name: `${pickTitle('rarity', item.rarity)} ${pickTitle('base', item.base)}`,
    affixes: item.affixes.map((affix) => ({
      id: affix.affix,
      text: `${affix.affix} +${affix.line.amount}`,
    })),
  }));

  const counts = reward.counts.map((count) => ({
    id: count.name,
    name: `${count.amount} × ${pickTitle('counted', count.name)}`,
    affixes: [],
  }));

  return [...items, ...counts];
}
