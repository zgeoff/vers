import type { World } from '@vers/core-simulator';
import invariant from 'tiny-invariant';

const LONGEST_FIGHT_MS = 60_000;
const PAY_WAIT_MS = 5000;

// A player with the game open on one device, who fights the same place each time.
export async function createPlayer(world: World) {
  const device = await world.open();

  await device.chooseAvatar(world.id);

  return {
    startFight: async () => {
      const answer = await device.startStage({
        avatarID: world.id,
        run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
        leavesStageID: null,
      });

      invariant(answer.kind === 'written', 'The fight starts');

      await world.flush(device);

      return answer;
    },
    finishFight: async () => {
      const before = await world.scan();

      world.advance(LONGEST_FIGHT_MS);

      await Bun.sleep(0);
      await world.flush(device);

      const deadline = performance.now() + PAY_WAIT_MS;

      let paid = await world.scan();

      while (paid.length === before.length && performance.now() < deadline) {
        await Bun.sleep(10);

        paid = await world.scan();
      }

      return paid;
    },
    readState: async () => {
      const links = world.deliveries.flatMap((delivery) => delivery.input.links);

      const entries = new Map(
        links.flatMap((link) =>
          link.kind === 'entry'
            ? [[link.entry.id, { role: link.entry.role, version: link.entry.version }]]
            : [],
        ),
      );

      return {
        entries: [...entries.values()],
        goods: await world.goods(),
        pay: await world.scan(),
      };
    },
  };
}
