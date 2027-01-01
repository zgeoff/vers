import type { Device } from '@vers/device';
import type { World } from '../../start-world';

const LIMIT_MS = 15_000;
const SHORTEST_MS = 1000;
const LONGEST_MS = 60_000;

// A repeat starts another fight as each one is paid, so its last fight always waits. This many
// payments show that the game keeps up.
const REPEAT_PAYMENTS = 3;

interface Parts {
  readonly world: Pick<World, 'id' | 'isCalling' | 'passTime' | 'readRow' | 'recover'>;
  readonly seat: Pick<World['laptop'], 'store' | 'unsent'>;

  // the device online with its tab open, or null once it is signed out
  readonly stayOnline: () => Promise<Device | null>;
}

// Passes time as a player does who stays online, and forces nothing. The limit is real time, and starts
// again each time that the game pays.
export async function waitForPay(parts: Parts) {
  const world = parts.world;
  let deadline = performance.now() + LIMIT_MS;
  let settledID: string | null = null;
  let stepMs = SHORTEST_MS;
  let payments = 0;

  while (performance.now() < deadline) {
    const device = await parts.stayOnline();

    if (!device) {
      return 'signed-out';
    }

    await world.recover();

    const avatar = world.readRow();

    const unsent = await parts.seat.unsent();

    if (avatar.isHeld) {
      return 'stuck';
    }

    if (unsent.fights === 0) {
      if (avatar.openEntryID !== null) {
        return 'fight-open';
      }

      if (avatar.tipEntryID === avatar.settledID) {
        return 'paid';
      }
    }

    if (avatar.settledID !== settledID) {
      settledID = avatar.settledID;
      deadline = performance.now() + LIMIT_MS;
      stepMs = SHORTEST_MS;
      payments++;
    }

    const repeats = await readRepeats(parts);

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

async function readRepeats(parts: Pick<Parts, 'seat' | 'world'>) {
  const saved = await parts.seat.store.readAvatar(parts.world.id);

  return Boolean(saved?.play.openStage && saved.play.plan?.repeats);
}
