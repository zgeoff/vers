import type { Device } from '@vers/device';
import { withWaves } from '@vers/rules/fixtures';
import type { buildGoldContent } from '@vers/rules/fixtures';
import type { World } from '../../start-world';
import { fight } from '../../with-device';
import { waitForPay } from '../wait-for-pay';

// Releases content where each wolf drops every item that it can, and wins one fight on it. A fight there
// has one wolf, which takes two hits of the starting weapon and one of the sword.
export async function winDrops(
  world: World,
  device: Device,
  content: ReturnType<typeof buildGoldContent>,
) {
  const encounter = content.encounter;
  const archetypes = encounter.archetypes.map((enemy) => ({ ...enemy, baseLife: 16 }));

  const drops = content.drops.map((enemy) => ({
    ...enemy,
    gives: enemy.gives.map((drop) =>
      drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop,
    ),
  }));

  await world.releaseContent({
    ...withWaves(content, { waveCountMin: 1, waveCountMax: 1 }),
    drops,
    encounter: { ...encounter, archetypes },
  });

  await world.flush(device);

  await fight(world, device);
  await waitForPay(world, 1);

  const goods = await world.goods();

  return goods.gear.map((row) => row.item);
}
