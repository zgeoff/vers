import type { World } from '../../start-world';

type SettledWorld = Pick<World, 'advanceRetry' | 'readRow' | 'recover'>;

export async function settlePlay(world: SettledWorld) {
  const visited = new Set<string | null>();

  let deadline = 0;
  let retries = 0;

  while (true) {
    await world.recover();

    const avatar = world.readRow();

    if (avatar.isHeld || avatar.tipEntryID === avatar.settledID) {
      return;
    }

    if (!visited.has(avatar.settledID)) {
      visited.add(avatar.settledID);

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
