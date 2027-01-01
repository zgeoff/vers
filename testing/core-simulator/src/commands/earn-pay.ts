import type { Device } from '@vers/device';
import type { World } from '../../start-world';
import { collectCloseAfter } from '../observations/collect-close-after';
import { readStable } from '../observations/read-stable';
import { leaveFight } from './leave-fight';
import type { waitForPay } from './wait-for-pay';

interface Parts {
  readonly world: Pick<World, 'commits' | 'id' | 'passTime' | 'recover' | 'scan' | 'store'>;

  // a device online with its tab open, whatever the steps before left behind
  readonly openOnline: () => Promise<Device>;
  readonly readStage: () => Promise<{ id: string } | null>;
  readonly waitForPay: () => ReturnType<typeof waitForPay>;
}

// Ends whatever plays, starts one more fight, leaves it, and passes time until the game has paid for it.
// A device online always has time for a fight, so nothing may refuse it.
export async function earnPay(parts: Parts) {
  const isIdle = await leavePlay(parts);

  if (!isIdle) {
    return { kind: 'stuck', reason: 'fight-never-ends' } as const;
  }

  const started = await startFight(parts);

  if (started.kind !== 'started') {
    return started;
  }

  await passTurn(parts.world, 60_000);

  const isLeft = await leavePlay(parts);
  const end = await parts.waitForPay();

  const closeID = collectCloseAfter(parts.world.commits, started.entryID);

  const rewards = await readStable(parts.world.scan, parts.world.recover);

  return isLeft && end === 'paid' && rewards.some((reward) => reward.entryID === closeID)
    ? ({ kind: 'paid' } as const)
    : ({ kind: 'stuck', reason: 'fight-not-paid' } as const);
}

// a tab that dies, or a repeat that begins as its fight ends, takes another try
const TRIES = 8;

async function leavePlay(parts: Parts) {
  const avatarID = parts.world.id;

  for (let tries = 0; tries < TRIES; tries++) {
    const device = await parts.openOnline();
    const saved = await parts.world.store.readAvatar(avatarID);

    if (!saved?.play.openStage && !saved?.play.plan?.repeats) {
      return true;
    }

    const stage = await parts.readStage();

    await leaveFight(device, avatarID, stage);

    // a repeat's next fight begins a moment after the last one
    await passTurn(parts.world, 1000);
  }

  return false;
}

async function passTurn(world: Pick<World, 'passTime'>, lengthMs: number) {
  await world.passTime(lengthMs);

  await new Promise((resolve) => {
    setImmediate(resolve);
  });
}

async function startFight(parts: Parts) {
  const avatarID = parts.world.id;
  let reason = 'never-started';

  for (let tries = 0; tries < TRIES; tries++) {
    const device = await parts.openOnline();

    const answer = await device.startStage({
      avatarID,
      run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
      leavesStageID: null,
    });

    const saved = await parts.world.store.readAvatar(avatarID);

    if (saved?.play.openStage) {
      return { kind: 'started', entryID: saved.play.openStage.entryID } as const;
    }

    reason = answer.kind === 'written' ? reason : answer.reason;

    await device.askForNews();
  }

  return { kind: 'stuck', reason } as const;
}
