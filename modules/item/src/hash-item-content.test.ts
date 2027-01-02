import { expect, test } from 'bun:test';
import { hashItemContent } from './hash-item-content';
import type { ItemContent } from './types';

test('it changes when any part of a recipe changes', () => {
  const content: ItemContent = {
    rarities: [{ name: 'common', title: 'Common', weight: 1, least: 0, most: 0 }],
    bases: [
      {
        name: 'blade',
        title: 'Blade',
        class: 'sword',
        slots: 1,
        lines: [{ stat: 'fight/damage', amount: 1 }],
      },
    ],
    affixes: [
      {
        name: 'keen',
        title: 'Keen',
        group: 'damage',
        weight: 1,
        fits: ['sword'],
        line: { stat: 'fight/damage', least: 1, most: 2 },
      },
    ],
    crafts: [
      {
        name: 'a/b',
        title: 'B',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 1 }],
        change: { kind: 'add', affixes: ['keen'] },
      },
    ],
  };

  const rarities = content.rarities.map((rarity) => ({ ...rarity, weight: 2 }));

  const bases = content.bases.map((base) => ({
    ...base,
    lines: [{ stat: 'fight/damage', amount: 2 } as const],
  }));

  const affixes = content.affixes.map((affix) => ({ ...affix, line: { ...affix.line, most: 3 } }));

  const crafts = content.crafts.map((craft) => ({
    ...craft,
    change: { kind: 'add', affixes: [] } as const,
  }));

  const dearer = content.crafts.map((craft) => ({
    ...craft,
    price: [{ name: 'gold', amount: 2 }],
  }));

  const hashes = [
    content,
    { ...content, rarities },
    { ...content, bases },
    { ...content, affixes },
    { ...content, crafts },
    { ...content, crafts: dearer },
  ].map((changed) => hashItemContent(changed));

  expect(new Set(hashes).size).toBe(6);
});
