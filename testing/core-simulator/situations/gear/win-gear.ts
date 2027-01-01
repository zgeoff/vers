import type { Device } from '@vers/device';
import { buildGoldContent } from '@vers/rules/fixtures';
import type { World } from '../../start-world';
import { required } from '../../with-device';
import { winDrops } from './win-drops';

// Wins a rare sword and a rare vest in one fight.
export async function winGear(world: World, device: Device) {
  const content = buildGoldContent();
  const rarities = content.items.rarities.filter((rarity) => rarity.name === 'rare');

  const won = await winDrops(world, device, { ...content, items: { ...content.items, rarities } });

  return {
    sword: required(won.find((item) => item.class === 'sword')),
    vest: required(won.find((item) => item.class === 'body-armour')),
  };
}
