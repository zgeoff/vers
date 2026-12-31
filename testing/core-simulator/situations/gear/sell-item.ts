import { z } from 'zod';
import type { World } from '../../start-world';

// Sells an item to the shop, and returns the kind of its answer.
export async function sellItem(world: World, itemID: string) {
  const answer = await world.shop('sell', { itemID });

  return z.object({ kind: z.string() }).parse(answer).kind;
}
