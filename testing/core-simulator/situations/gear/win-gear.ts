import type { Device } from '@vers/device';
import { buildGoldContent } from '@vers/rules/fixtures';
import type { World } from '../../start-world';
import { fight, required } from '../../with-device';
import { waitForPay } from '../wait-for-pay';

// Releases content where each wolf drops a rare sword and vest, and wins one fight on it. A fight there
// has one wolf, which takes two hits of the starting weapon and one of the sword.
export async function winGear(world: World, device: Device) {
  const content = buildGoldContent();
  const encounter = content.encounter;
  const archetypes = encounter.archetypes.map((enemy) => ({ ...enemy, baseLife: 16 }));
  const tuning = { ...encounter.tuning, waveCountMin: 1, waveCountMax: 1 };

  const drops = content.drops.map((enemy) => ({
    ...enemy,
    gives: enemy.gives.map((drop) =>
      drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop,
    ),
  }));

  const items = {
    ...content.items,
    rarities: content.items.rarities.filter((rarity) => rarity.name === 'rare'),
  };

  await world.releaseContent({
    ...content,
    drops,
    items,
    encounter: { ...encounter, archetypes, tuning },
  });

  await world.flush(device);

  await fight(world, device);
  await waitForPay(world, 1);

  const goods = await world.goods();

  const won = goods.gear.map((row) => row.item);

  return {
    sword: required(won.find((item) => item.class === 'sword')),
    vest: required(won.find((item) => item.class === 'body-armour')),
  };
}
