import type { World } from '@vers/core-simulator';
import invariant from 'tiny-invariant';
import { z } from 'zod';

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

    // each entry that the game took, with the life of the wolves in the fight that it opens
    readState: async () => {
      const links = world.deliveries.flatMap((delivery) => delivery.input.links);

      const taken = new Map(
        links.flatMap((link) => (link.kind === 'entry' ? [[link.entry.id, link.entry]] : [])),
      );

      const entries = Array.from(taken.values(), (entry) => ({
        role: entry.role,
        version: entry.version,
        wolfLives: collectWolfLives(entry.stated.core),
      }));

      return { entries, goods: await world.goods() };
    },
  };
}

const LineSchema = z.object({ stat: z.string(), amount: z.number() });
const EnemySchema = z.object({ lines: LineSchema.array() });
const EncounterSchema = z.object({ groups: EnemySchema.array().array() });
const InputSchema = z.object({ encounter: EncounterSchema });
const StageSchema = z.object({ input: InputSchema });
const CoreSchema = z.object({ openStage: StageSchema.nullable() });

function collectWolfLives(core: unknown): Array<number> {
  const groups = CoreSchema.parse(core).openStage?.input.encounter.groups ?? [];
  const lines = groups.flat().flatMap((enemy) => enemy.lines);

  const lives = lines
    .filter((line) => line.stat === 'fight/life')
    .map((line) => line.amount / 1000);

  return [...new Set(lives)];
}
