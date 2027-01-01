import type { World } from '../../start-world';
import { readStable } from '../observations/read-stable';

type SettledWorld = Pick<World, 'advanceRetry' | 'read' | 'recover'>;

export async function settlePlay(world: SettledWorld) {
  const visited = new Set<string | null>();

  let deadline = 0;
  let retries = 0;

  while (true) {
    await world.recover();

    const avatar = await readStable(world.read, world.recover);

    if (avatar.news.isHeld || avatar.tipEntryID === avatar.news.settledID) {
      return;
    }

    if (!visited.has(avatar.news.settledID)) {
      visited.add(avatar.news.settledID);

      retries = 0;
      deadline = performance.now() + 15_000;
    }

    if (performance.now() > deadline || retries >= 64) {
      throw new Error('Settlement stopped advancing');
    }

    if (world.advanceRetry()) {
      retries++;
    } else {
      await Bun.sleep(10);
    }
  }
}
