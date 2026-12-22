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

test('it saves the first fight on a second device that caught up', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.closeTab('laptop');
  await world.passTime(600_000);
  await world.signIn('phone');
  await world.passTime(5000);
  await world.startFight('phone', 0);
  await world.passTime(30_000);
  await world.stopFight('phone');
  await world.settle();

  const play = await world.readPlay();

  expect(play.missingFights).toStrictEqual([]);
});

test('it keeps fighting on a second device that took over a fight', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.closeTab('laptop');
  await world.passTime(30_000);
  await world.signIn('phone');
  await world.passTime(600_000);

  const phone = await world.readDevice('phone');

  expect(phone.fightingAt).not.toBeNull();
});

test('it saves the first fight on a second device that stopped the one it took over', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.closeTab('laptop');
  await world.signIn('phone');
  await world.stopFight('phone');
  await world.startFight('phone', 0);
  await world.passTime(30_000);
  await world.stopFight('phone');
  await world.settle();

  const play = await world.readPlay();

  expect(play.missingFights).toStrictEqual([]);
});

test('it plays out the time away when the last checkpoints were unsent at close', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.closeTab('laptop');
  await world.passTime(600_000);
  await world.openTab('laptop');
  await world.passTime(5000);
  await world.stopFight('laptop');
  await world.settle();

  const player = await world.readPlayer();

  // a second device that catches up on the same ten minutes earns 2275
  expect(player.xp).toBeGreaterThan(1000);
});

test('it plays out the time away in a fight that started with no connection', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.closeTab('laptop');
  await world.passTime(600_000);
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.passTime(5000);
  await world.stopFight('laptop');
  await world.settle();

  const player = await world.readPlayer();

  expect(player.heldFights).toStrictEqual([]);
  expect(player.xp).toBeGreaterThan(1000);
});

test('it pays for fights played after an offline fight that was lost', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.dropConnection('laptop');
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(3000);
  await world.closeTab('laptop');
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.passTime(360_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for fights played after one that was stopped before its first save', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.passTime(360_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.deliveredFights).toBe(2);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for a fight played after two start taps that failed with no connection', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.startFight('laptop', 0);
  await world.restoreConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.passTime(360_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.missingFights).toStrictEqual([]);
  expect(play.deliveredFights).toBe(2);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for two fights that were both stopped with no connection', async () => {
  const ctx = await setupTest();
  const world = await createCurrentCodeWorld(ctx.server, 34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.dropConnection('laptop');
  await world.passTime(5000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');
  await world.restoreConnection('laptop');
  await world.passTime(30_000);
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');
  await world.passTime(360_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.missingFights).toStrictEqual([]);
  expect(play.deliveredFights).toBe(3);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for a fight started in place of one that had saved nothing', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses the second fight at the first place
  const world = await createCurrentCodeWorld(ctx.server, 482);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(108_000);
  await world.settle();
  await world.startFight('laptop', 0);
  await world.startFight('laptop', 1);
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.passTime(1000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(30_000);
  await world.stopFight('laptop');
  await world.passTime(360_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(player.xp).toBe(play.deliveredXP);
});

test('it accepts the fight after one whose start was taken while the reply was lost', async () => {
  const ctx = await setupTest();

  // under this world seed, a fight that follows a win is seconds old at the end of the wait
  const world = await createCurrentCodeWorld(ctx.server, 109);

  await world.signIn('laptop');
  await world.startFight('laptop', 1);
  await world.passTime(102_000);
  await world.settleOne();
  await world.startFight('laptop', 0);
  await world.passTime(66_000);
  await world.dropConnection('laptop');
  await world.loseNextReply('laptop');
  await world.startFight('laptop', 3);
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.passTime(1000);
  await world.stopFight('laptop');
  await world.passTime(360_000);
  await world.settle();

  const player = await world.readPlayer();

  expect(player.rejectedFights).toStrictEqual([]);
});

test('it starts no fight at a reopen after a loss that ended the play', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses the second fight at the first place
  const world = await createCurrentCodeWorld(ctx.server, 482);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(108_000);
  await world.chooseAutoRetry('laptop', true);
  await world.closeTab('laptop');
  await world.passTime(600_000);
  await world.openTab('laptop');
  await world.passTime(5000);

  const laptop = await world.readDevice('laptop');

  expect(laptop.fightingAt).toBeNull();
});
