import { buildGoldContent } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { chooseAvatar } from './pages/choose-avatar';
import { readSaved } from './pages/read-saved';
import { startScenario } from './start-scenario';
import type { DeviceHome } from './types';

const FIGHT = {
  run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
  leavesStageID: null,
} as const;

interface SignedInOptions {
  // a quarter of an hour for each fight, in place of 2.5 seconds
  readonly hasLongFights?: boolean;
}

// The real services, one avatar, and a device that has it and is ready to play.
export async function startSignedIn(options: SignedInOptions = {}) {
  const scenario = await startScenario();

  const world = scenario.world;
  const homes: Array<DeviceHome> = [];

  if (options.hasLongFights === true) {
    await world.services.releaseContent(buildLongFights());
  }

  const openHome = async () => {
    const home = await scenario.openHome();

    homes.push(home);

    return home;
  };

  const createAvatar = async (name: string, accountID = 'simulator') => {
    const created = await world.readGame(
      (game) => game.createAvatar({ name, way: 'trade', requestID: crypto.randomUUID() }),
      accountID,
    );

    invariant(created.kind === 'created');

    return created.avatar.avatarID;
  };

  const home = await openHome();
  const avatarID = await createAvatar('Sage');

  await home.signInAs('simulator');

  const page = await home.openPage();

  await page.startWatch(avatarID);

  await chooseAvatar(page, avatarID);

  return {
    built: scenario.built,
    world,
    home,
    page,
    avatarID,
    openHome,
    createAvatar,
    start: { ...FIGHT, avatarID },
    stop: async () => {
      for (const opened of homes) {
        await opened.stop();
      }

      await world.stop();
    },

    // plays whole fights, one start for each
    playFights: async (count: number, on = page, id = avatarID) => {
      const ended: Array<string> = [];

      for (let played = 0; played < count; played += 1) {
        const started = await on.startStage({ ...FIGHT, avatarID: id });

        invariant(started.kind === 'written', JSON.stringify(started));

        // it starts after 5 seconds and ends within 3 more, and its repeat isn't due by then
        await world.skip(8000);

        const entryID = await waitFor(async () => {
          const saved = await readSaved(on, id);

          const last = saved.summary.closes.at(-1)?.entryID;

          invariant(saved.play.openStage === null && last !== undefined && !ended.includes(last));

          return last;
        });

        ended.push(entryID);
      }

      return ended;
    },

    // ends the repeat, with a fight that it starts and leaves
    stopRepeat: async () => {
      await page.startStage({ ...FIGHT, avatarID });

      const saved = await readSaved(page, avatarID);

      const stageID = saved.play.openStage?.stageID;

      invariant(stageID !== undefined);

      return page.leaveStage({ avatarID, stageID });
    },

    // each fight that the game has paid, oldest first
    waitForPaid: (count: number, id = avatarID) =>
      waitFor(async () => {
        const answer = await world.readGame((game) =>
          game.readRewards({ avatarID: id, cursor: null }),
        );

        invariant(answer.kind !== 'restart');
        invariant(answer.rewards.length >= count, `paid ${answer.rewards.length} of ${count}`);

        return answer.rewards.map((reward) => reward.entryID).toReversed();
      }),
  };
}

function buildLongFights() {
  const content = buildGoldContent();

  return {
    ...content,
    encounter: {
      ...content.encounter,
      archetypes: content.encounter.archetypes.map(buildSlowEnemy),
    },
  };
}

type Enemy = ReturnType<typeof buildGoldContent>['encounter']['archetypes'][number];

function buildSlowEnemy(enemy: Enemy): Enemy {
  return {
    ...enemy,
    baseLife: 10_000,
    skills: [{ id: 'weapon', attackMs: 300_000, leastMilli: 70_000, mostMilli: 70_000 }],
  };
}
