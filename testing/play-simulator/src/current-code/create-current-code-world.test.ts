import { expect, onTestFinished, test } from 'bun:test';
import { createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { buildChaosSteps } from '../chaos/build-chaos-steps';
import { runSteps } from '../chaos/run-steps';
import { createCurrentCodeWorld } from './create-current-code-world';
import { createSimulatedServer } from './create-simulated-server';

async function setupTest() {
  const databaseURL = await createDatabaseFromTemplate();
  const server = await createSimulatedServer(databaseURL);

  onTestFinished(() => server.stop());

  return { server };
}

test('it pays for a fight that was played and stopped with the connection up', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 1);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(60_000);
  await world.stopFight('laptop');
  await world.passTime(20_000);
  await world.settle();

  const player = await world.readPlayer();

  expect(player).toStrictEqual({
    clearedPlaces: [],
    heldFights: [],
    items: expect.toBeArrayOfSize(8),
    level: 2,
    rejectedFights: [],
    xp: 102,
  });
});

test('it repeats a run exactly from the same seed', async () => {
  const ctx = await setupTest();
  const first = await createCurrentCodeWorld(ctx.server, 7);

  await runSteps(first, buildChaosSteps(7));

  await first.remove();

  const second = await createCurrentCodeWorld(ctx.server, 7);

  await runSteps(second, buildChaosSteps(7));

  expect(first.readTrace().length).toBeGreaterThan(20);
  expect(second.readTrace()).toStrictEqual(first.readTrace());
});

test('it pays what the fight gave when the device claims more XP', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 1);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.inflateNextDelivery('laptop');
  await world.passTime(60_000);
  await world.stopFight('laptop');
  await world.passTime(20_000);
  await world.settle();

  const player = await world.readPlayer();

  expect(player.xp).toBe(102);
});

test('it starts a fight after a lost reply and a closed tab', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.loseNextReply('laptop');
  await world.passTime(10_000);
  await world.closeTab('laptop');
  await world.openTab('laptop');
  await world.passTime(5000);
  await world.startFight('laptop', 0);

  const laptop = await world.readDevice('laptop');

  expect(laptop.fightingAt).not.toBeNull();
});

test('it delivers an offline fight that followed one ending offline', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.dropConnection('laptop');
  await world.passTime(150_000);
  await world.closeTab('laptop');
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.passTime(5000);
  await world.stopFight('laptop');
  await world.openTab('laptop');

  const play = await world.readPlay();

  expect(play.missingFights).toStrictEqual([]);
});
