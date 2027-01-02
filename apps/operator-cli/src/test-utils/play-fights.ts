import type { World } from '@vers/core-simulator';
import {
  loadWorldRules,
  readSaved,
  required,
  start,
  until,
} from '@vers/core-simulator/with-device';
import type { Device } from '@vers/device';

interface Evening {
  readonly avatarID: string;
  readonly count: number;

  // works each fight out as it starts, as a changed app could, and leaves the ones it would lose
  readonly leavesLosses: boolean;
}

// Plays fights one after another, then ends the run.
export async function playFights(world: World, device: Device, evening: Evening) {
  const avatarID = evening.avatarID;

  await device.chooseAvatar(avatarID);

  for (let played = 0; played < evening.count; played += 1) {
    const before = await readSaved(world, avatarID);

    if (!before.play.openStage) {
      await device.startStage({ ...start, avatarID });
    }

    const saved = await readSaved(world, avatarID);

    const open = required(saved.play.openStage);

    const loaded = await loadWorldRules(world, open.version.number);

    const stage = required(loaded.rules.readCore(saved.play.core).openStage);
    const fight = loaded.rules.createStage(stage.input);

    fight.advance(stage.input.maximumMs);

    const outcome = fight.readOutcome();
    const isLeft = evening.leavesLosses && outcome.end === 'defeated';
    const waitMs = saved.play.playedUntilMs - world.now();

    world.advance(waitMs + outcome.atMs - (isLeft ? 1 : 0));

    if (isLeft) {
      await device.leaveStage({ avatarID, stageID: stage.id });
    }

    await until(async () => {
      const after = await readSaved(world, avatarID);

      return after.play.openStage?.entryID !== open.entryID;
    });
  }

  // a win repeats, so the run goes on until the player leaves it
  await until(async () => {
    const last = await readSaved(world, avatarID);

    const stageID = last.play.openStage?.stageID ?? last.play.plan?.repeats?.nodeID;

    if (stageID !== undefined) {
      await device.leaveStage({ avatarID, stageID });
    }

    return stageID === undefined;
  });
}
