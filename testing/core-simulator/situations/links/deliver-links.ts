import type { ChainLink } from '@vers/play/contract';
import type { World } from '../../start-world';
import { readSaved } from '../../with-device';

// Sends links straight to the game, past the device, which stays offline.
export async function deliverLinks(
  world: World,
  links: ReadonlyArray<ChainLink>,
  afterID: string | null = null,
  avatarID = world.id,
) {
  const saved = await readSaved(world, avatarID);

  const historyID = saved.identity.historyID;

  return world.deliver({
    avatarID,
    deviceID: 'laptop',
    historyID,
    afterID,
    links,
    plan: null,
    rights: [],
  });
}
