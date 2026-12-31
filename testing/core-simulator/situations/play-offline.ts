import assert from 'node:assert/strict';
import type { Device } from '@vers/device';
import type { World } from '../start-world';
import { readSaved, required, start, until } from '../with-device';

type Play = 'fight' | 'leave';

interface PlayOptions {
  readonly avatarID?: string;

  // the node of each fight, the first node when it's missing
  readonly nodeIDs?: ReadonlyArray<string>;
}

// Plays with no connection, and returns every link that the device has still to send.
export async function playOffline(
  world: World,
  device: Device,
  plays: ReadonlyArray<Play>,
  options: PlayOptions = {},
) {
  const avatarID = options.avatarID ?? world.id;

  world.connect(false);

  for (const [index, play] of plays.entries()) {
    const run = { ...start.run, nodeID: options.nodeIDs?.[index] ?? start.run.nodeID };

    const started = await device.startStage({ ...start, run, avatarID });

    assert.equal(started.kind, 'written');

    if (play === 'leave') {
      const saved = await readSaved(world, avatarID);

      const stageID = required(required(saved.play.openStage).stageID);

      const left = await device.leaveStage({ avatarID, stageID });

      assert.equal(left.kind, 'written');
    } else {
      // the fight starts after five seconds, ends before eight, and its repeat isn't due by then
      world.advance(8000);

      await until(async () => {
        const saved = await readSaved(world, avatarID);

        return saved.play.openStage === null;
      });
    }
  }

  return world.store.readUnsent(avatarID);
}
