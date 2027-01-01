import type { World } from '../../start-world';

// Burns an item of the avatar's, as a feature that takes goods does, and returns the kind of the
// ledger's answer. An item that a device may be fighting with stays.
export async function burnItem(world: World, itemID: string) {
  const answer = await world.burnItem(itemID);

  return answer.kind;
}
