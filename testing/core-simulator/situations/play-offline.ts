import { expect } from 'bun:test';
import type { Device } from '@vers/device';
import type { World } from '../start-world';
import { readSaved, required, start } from '../with-device';

type Play = 'fight' | 'leave';

// Plays with no connection, and returns every link that the device has still to send.
export async function playOffline(
  world: World,
  device: Device,
  plays: ReadonlyArray<Play>,
  avatarID = world.id,
) {
  world.connect(false);

  for (const play of plays) {
    const started = await device.startStage({ ...start, avatarID });

    expect(started).toStrictEqual({ kind: 'written' });

    if (play === 'leave') {
      const saved = await readSaved(world, avatarID);

      const stageID = required(required(saved.play.openStage).stageID);

      const left = await device.leaveStage({ avatarID, stageID });

      expect(left).toStrictEqual({ kind: 'written' });
    } else {
      // the fight starts after five seconds, ends before eight, and its repeat isn't due by then
      world.advance(8000);
    }

    await device.sendAll();
  }

  return world.store.readUnsent(avatarID);
}
