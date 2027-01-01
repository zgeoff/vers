import type { World } from '../../start-world';

export async function burnItem(world: World, itemID: string) {
  const answer = await world.burnItem(itemID);

  return answer.kind;
}
