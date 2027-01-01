import type { Device } from '@vers/device';
import type { World } from '../../start-world';
import { readStable } from '../observations/read-stable';

const LIMIT_MS = 15_000;
const SHORTEST_MS = 1000;
const LONGEST_MS = 60_000;

// A repeat starts another fight as each one is paid, so its last fight always waits. This many
// payments show that the game keeps up.
const REPEAT_PAYMENTS = 3;

type PaidWorld = Pick<
  World,
  | 'connect'
  | 'connected'
  | 'disarmDelay'
  | 'id'
  | 'isCalling'
  | 'passTime'
  | 'read'
  | 'recover'
  | 'store'
  | 'unsent'
>;

// Passes time as a player does who stays online, and forces nothing. The limit is real time, and starts
// again each time that the game pays.
export async function waitForPay(world: PaidWorld, stayOpen: () => Promise<Device>) {
  let deadline = performance.now() + LIMIT_MS;
  let settledID: string | null = null;
  let stepMs = SHORTEST_MS;
  let payments = 0;

  world.disarmDelay();

  while (performance.now() < deadline) {
    const device = await stayOpen();

    if (!world.connected()) {
      world.connect(true);

      await device.askForNews();
    }

    const avatar = await readStable(world.read, world.recover);
    const unsent = await world.unsent();

    if (avatar.news.isHeld) {
      return 'stuck';
    }

    if (unsent.fights === 0) {
      if (avatar.openStage) {
        return 'fight-open';
      }

      if (avatar.tipEntryID === avatar.news.settledID) {
        return 'paid';
      }
    }

    if (avatar.news.settledID !== settledID) {
      settledID = avatar.news.settledID;
      deadline = performance.now() + LIMIT_MS;
      stepMs = SHORTEST_MS;
      payments++;
    }

    const repeats = await readRepeats(world);

    if (repeats && payments > REPEAT_PAYMENTS) {
      return 'fight-open';
    }

    // time that jumps past a running call's limit would end the call each time
    if (!world.isCalling()) {
      await world.passTime(stepMs);

      stepMs = Math.min(stepMs * 2, LONGEST_MS);
    }

    await Bun.sleep(5);
  }

  return 'stuck';
}

async function readRepeats(world: Pick<World, 'id' | 'store'>) {
  const saved = await world.store.readAvatar(world.id);

  return Boolean(saved?.play.openStage && saved.play.plan?.repeats);
}
