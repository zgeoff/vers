import { expect, onTestFinished, test } from 'bun:test';
import { createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { buildChaosSteps } from '../chaos/build-chaos-steps';
import { runSteps } from '../chaos/run-steps';
import type { PlayWorld } from '../types';
import { createCurrentCodeWorld } from './create-current-code-world';
import { createSimulatedServer } from './create-simulated-server';

async function setupTest(options: Readonly<{ offlineLimitMs?: number }> = {}) {
  const databaseURL = await createDatabaseFromTemplate();
  const server = await createSimulatedServer(databaseURL, options);

  const worlds: Array<PlayWorld> = [];

  onTestFinished(async () => {
    const unspent = worlds.flatMap((world) => world.collectUnspent());

    await server.stop();

    // a trick or a fault that never happened leaves the test with nothing to judge
    expect(unspent).toStrictEqual([]);
  });

  const createWorld = async (avatarSeed: number, playerName?: string): Promise<PlayWorld> => {
    const world = await createCurrentCodeWorld(server, avatarSeed, playerName);

    worlds.push(world);

    return world;
  };

  return { createWorld };
}

test('it pays for a fight that was played and stopped with the connection up', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(1);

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
  const first = await ctx.createWorld(7);

  await runSteps(first, buildChaosSteps(7));

  await first.remove();

  const second = await ctx.createWorld(7);

  await runSteps(second, buildChaosSteps(7));

  expect(first.readTrace().length).toBeGreaterThan(20);
  expect(second.readTrace()).toStrictEqual(first.readTrace());
});

test('it starts a fight after a lost reply and a closed tab', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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
  const world = await ctx.createWorld(34);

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

  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for fights played after one that was stopped before its first save', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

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
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for a fight played after two start taps that failed with no connection', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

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
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for two fights that were both stopped with no connection', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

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
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for a fight started in place of one that had saved nothing', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses the second fight at the first place
  const world = await ctx.createWorld(482);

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

  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it accepts the fight after one whose start was taken while the reply was lost', async () => {
  const ctx = await setupTest();

  // under this world seed, a fight that follows a win is seconds old at the end of the wait
  const world = await ctx.createWorld(109);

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
  const world = await ctx.createWorld(482);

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

test('it plays on past a loss when auto-retry was turned on with no connection', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses each of the first three fights
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(3000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(6000);
  await world.closeTab('laptop');
  await world.passTime(300_000);
  await world.restoreConnection('laptop');
  await world.openTab('laptop');

  const laptop = await world.readDevice('laptop');

  expect(laptop.fightingAt).not.toBeNull();
});

test('it stops at a loss when auto-retry was turned off with no connection', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses the first fight
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(3000);
  await world.dropConnection('laptop');
  await world.chooseAutoRetry('laptop', false);
  await world.closeTab('laptop');
  await world.passTime(300_000);
  await world.restoreConnection('laptop');
  await world.openTab('laptop');

  const laptop = await world.readDevice('laptop');

  expect(laptop.fightingAt).toBeNull();
});

test('it gives another device the auto-retry choice that was made with no connection', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses each of the first three fights
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(3000);
  await world.dropConnection('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.closeTab('laptop');
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.closeTab('laptop');
  await world.passTime(300_000);
  await world.signIn('phone');

  const phone = await world.readDevice('phone');

  expect(phone.fightingAt).not.toBeNull();
});

test('it starts no fight at another place once the device cannot save', async () => {
  // The situation asks for more: a start at any place is refused with the reason. Today a start at
  // the same place joins the frozen fight, and one at another place ends that fight. Neither says so.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(138_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.startFight('laptop', 1);

  const second = await world.readDevice('laptop');

  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(5000);
  await world.breakStorage('laptop');
  await world.passTime(12_000);

  const told = await world.readDevice('laptop');

  await world.dismissNotices('laptop');

  const dismissed = await world.readDevice('laptop');

  const lineCount = world.readTrace().length;

  await world.startFight('laptop', 1);
  await world.passTime(20_000);

  const laptop = await world.readDevice('laptop');

  expect(second.fightingAt).not.toBeNull();
  expect(second.fightingAt).not.toBe(told.fightingAt);
  expect(told.notices).toStrictEqual(['cannot-save']);
  expect(dismissed.notices).toStrictEqual([]);

  expect(world.readTrace().slice(lineCount)).toContain(
    `laptop fight at ${second.fightingAt} failed`,
  );

  expect(laptop.fightingAt).not.toBe(second.fightingAt);
});

test('it plays out the time away once the connection is back after an opening without one', async () => {
  // The situation asks for more: the game opens where it left off and plays with no connection.
  // Today it waits for the connection.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.closeTab('laptop');
  await world.dropConnection('laptop');
  await world.passTime(300_000);
  await world.openTab('laptop');
  await world.restoreConnection('laptop');
  await world.passTime(1000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.keptPlayMs).toBeGreaterThan(250_000);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it counts the clear of a place once when the player clears it again', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(400_000);
  await world.stopFight('laptop');
  await world.passTime(20_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(player.clearedPlaces).toStrictEqual(play.deliveredClears);
  expect(play.deliveredWins).toBeGreaterThan(1);
  expect(player.clearedPlaces).toBeArrayOfSize(1);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it opens no place for a lost fight or for one the player left', async () => {
  const ctx = await setupTest();

  // under this world seed, the player loses the first fight
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(40_000);
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.stopFight('laptop');
  await world.passTime(20_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.lostFights).toBe(1);
  expect(play.deliveredFights).toBe(2);
  expect(player.clearedPlaces).toStrictEqual([]);
});

test('it starts each fight with all the XP earned so far while none of it is paid', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(13);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(120_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);

  const earlier = await world.readPlay();
  const laptop = await world.readDevice('laptop');

  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(earlier.deliveredXP).toBeGreaterThan(0);
  expect(laptop.knownXP).toBe(earlier.deliveredXP);
  expect(play.missingFights).toStrictEqual([]);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it starts a fight on a new device with all the XP earned so far while none of it is paid', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(13);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.signIn('phone');
  await world.startFight('phone', 0);

  const play = await world.readPlay();
  const phone = await world.readDevice('phone');

  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(phone.knownXP).toBe(play.deliveredXP);
});

test('it goes on from the last delivered play after the browser loses its storage', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');

  const delivered = await world.readPlay();

  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.clearStorage('laptop');
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);

  const laptop = await world.readDevice('laptop');

  await world.passTime(22_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(laptop.knownXP).toBe(delivered.deliveredXP);
  expect(play.deliveredFights).toBe(2);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it counts the play that a sign-out would lose, then never delivers it', async () => {
  // The situation asks for more: the player is asked first, and a cancel keeps the play. The question
  // belongs to the web app, which the simulator lacks.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');

  const delivered = await world.readPlay();

  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');

  const laptop = await world.readDevice('laptop');

  await world.signOut('laptop');
  await world.restoreConnection('laptop');
  await world.signIn('laptop');
  await world.passTime(20_000);
  await world.settle();

  const player = await world.readPlayer();

  expect(laptop.undeliveredFights).toBe(1);
  expect(delivered.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(delivered.deliveredXP);
});

test('it stops playing at the offline limit, after a warning', async () => {
  // The situation asks for more: within the next day, all that the device shows as earned is saved.
  // Today the fight that crosses the limit is lost whole.

  const ctx = await setupTest({ offlineLimitMs: 300_000 });
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.dropConnection('laptop');
  await world.passTime(280_000);

  const warned = await world.readDevice('laptop');

  await world.passTime(120_000);

  const atLimit = await world.readPlay();

  await world.passTime(300_000);

  const later = await world.readPlay();
  const laptop = await world.readDevice('laptop');

  expect(warned.notices).toStrictEqual(['offline-limit-near']);
  expect(laptop.notices).toStrictEqual(['offline-limit-near', 'offline-limit-reached']);
  expect(atLimit.keptPlayMs).toBeWithin(300_000, 375_000);
  expect(later.keptPlayMs).toBe(atLimit.keptPlayMs);
});

test('it never delivers play the player gave up by signing in on a device that plays nothing', async () => {
  // The situation asks for more: this holds when the first tab was closed too. Today that play is
  // still paid.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');

  const delivered = await world.readPlay();

  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');
  await world.signIn('phone');
  await world.restoreConnection('laptop');
  await world.signIn('laptop');
  await world.passTime(20_000);
  await world.settle();

  const player = await world.readPlayer();

  expect(delivered.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(delivered.deliveredXP);
});

test('it delivers an hour away that is too much for one request', async () => {
  // The situation asks for more: the play goes in pieces with a size limit, the server
  // refuses a bigger one, and after a failure half-way only the rest goes again. None is tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.chooseAutoRetry('laptop', true);
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.closeTab('laptop');
  await world.passTime(3_600_000);
  await world.openTab('laptop');

  const play = await world.readPlay();

  expect(play.keptPlayMs).toBeGreaterThan(3_500_000);
  expect(play.missingFights).toStrictEqual([]);
});

test('it stops the fight on a device that lost the account to another, and says so', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.signIn('phone');
  await world.passTime(20_000);

  const laptop = await world.readDevice('laptop');
  const phone = await world.readDevice('phone');

  await world.stopFight('phone');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(laptop.fightingAt).toBeNull();
  expect(laptop.notices).toStrictEqual(['playing-elsewhere']);
  expect(phone.fightingAt).not.toBeNull();
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for the fights after one whose start was all the tab saved before it crashed', async () => {
  // The situation asks for more: a start that was half saved is whole or absent. Storage here is in
  // memory, so it never holds half of one.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.crashTabAfterSaves('laptop', 1);
  await world.startFight('laptop', 0);
  await world.restoreConnection('laptop');
  await world.openTab('laptop');
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.deliveredFights).toBe(2);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it drops an offline fight the game refuses for good and those after it, and saves the next', async () => {
  // The situation asks for more: the fight is held first, and leaves the device only when
  // a person rejects it. Here the game refuses it at once.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.dropConnection('laptop');
  await world.stopFight('laptop');
  await world.refuseNextFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.restoreConnection('laptop');
  await world.passTime(30_000);

  const laptop = await world.readDevice('laptop');

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(laptop.undeliveredFights).toBe(0);
  expect(laptop.notices).toStrictEqual(['play-refused']);
  expect(play.missingFights).toBeArrayOfSize(2);
  expect(play.deliveredFights).toBe(2);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it saves a later fight when the end of the one before was rejected', async () => {
  // The situation asks for more: one fight at most is refused, and the same holds when the
  // rules change between the two fights. Neither is tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(24_000);
  await world.settle();
  await world.cheat('laptop', 'change-fight');
  await world.passTime(30_000);
  await world.settle();

  const rejected = await world.readPlayer();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const player = await world.readPlayer();

  expect(rejected.rejectedFights).toBeArrayOfSize(1);
  expect(player.rejectedFights).toStrictEqual(rejected.rejectedFights);
  expect(player.xp).toBeGreaterThan(rejected.xp);
});

test('it pays nothing for a fight that was running as the one before it was rejected', async () => {
  // The situation asks for more: the fight goes on to its end, then the player is told what was lost.
  // Today a player whose later fight was already saved is told nothing.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.cheat('laptop', 'change-fight');
  await world.passTime(4000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.settle();
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const player = await world.readPlayer();

  expect(player.rejectedFights).toBeArrayOfSize(2);
  expect(player.xp).toBe(0);
});

test('it pays once for the ground of a fight whose first part was paid and whose second was rejected', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(22_000);
  await world.settle();

  const paid = await world.readPlayer();

  await world.cheat('laptop', 'change-fight');
  await world.passTime(4000);
  await world.stopFight('laptop');
  await world.settle();

  const before = await world.readPlay();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const after = await world.readPlay();
  const player = await world.readPlayer();

  expect(paid.items).not.toBeEmpty();
  expect(player.rejectedFights).toBeArrayOfSize(1);
  expect(player.items).toIncludeAllMembers([...paid.items]);

  expect(player.items).toBeArrayOfSize(
    paid.items.length + after.deliveredItems - before.deliveredItems,
  );

  expect(player.xp).toBe(paid.xp + after.deliveredXP - before.deliveredXP);
});

test('it saves a fight at a place whose last fight the game refused', async () => {
  // The situation asks for more: the same holds for a next start made online. Only the
  // offline one is tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.refuseNextFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.restoreConnection('laptop');
  await world.passTime(20_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.missingFights).toBeArrayOfSize(1);
  expect(play.deliveredFights).toBe(2);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for nothing after a held fight, at any place, until the hold ends', async () => {
  // The situation asks for more: every fight played during the hold is paid after it. Today a fight
  // that starts during the hold is refused, and a later one is rejected once the hold ends, so the
  // fights here all end before it.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(150_000);
  await world.stopFight('laptop');
  await world.settle();

  const before = await world.readPlayer();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 1);

  const next = await world.readDevice('laptop');

  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.holdNextFight();
  await world.settle();

  const held = await world.readPlayer();

  await world.releaseHeldFights();
  await world.settle();

  const play = await world.readPlay();
  const released = await world.readPlayer();

  expect(before.clearedPlaces).not.toContain(next.fightingAt);
  expect(next.fightingAt).not.toBeNull();
  expect(play.deliveredFights).toBe(4);
  expect(before.clearedPlaces).not.toBeEmpty();
  expect(held.heldFights).toBeArrayOfSize(1);
  expect(held.rejectedFights).toStrictEqual([]);
  expect(held.xp).toBe(before.xp);
  expect(released.heldFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(released.xp).toBe(play.deliveredXP);
});

test.each([[1], [2]])(
  'it lets nothing land from a device that lost the account while its play was on the way (step %i)',
  async (steps) => {
    // The situation asks for more: a third device takes over while the second one takes the
    // fight. Only two devices are tested.

    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(12_000);
    await world.stallNextRequest('laptop', steps);
    await world.passTime(12_000);

    const before = await world.readPlay();

    await world.signIn('phone');
    await world.finishStalled();

    const taken = await world.readPlay();

    await world.passTime(5000);
    await world.stopFight('phone');
    await world.settle();

    const laptop = await world.readDevice('laptop');
    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(taken.deliveredXP).toBe(before.deliveredXP);
    expect(laptop.fightingAt).toBeNull();
    expect(laptop.notices).toStrictEqual(['playing-elsewhere']);
    expect(play.missingFights).toStrictEqual([]);
    expect(player.rejectedFights).toStrictEqual([]);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test.each([[6], [10], [14]])(
  'it keeps one fight when its start arrives twice at once (step %i)',
  async (steps) => {
    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.repeatNextStart('laptop');
    await world.startFight('laptop', 0);
    await world.stallNextRequest('laptop', steps);
    await world.passTime(12_000);

    const before = await world.readPlay();

    await world.finishStalled();

    const joined = await world.readPlay();

    await world.passTime(6000);
    await world.stopFight('laptop');
    await world.settle();

    const laptop = await world.readDevice('laptop');
    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(before.deliveredFights).toBe(0);
    expect(joined.deliveredFights).toBe(1);
    expect(laptop.notices).toStrictEqual([]);
    expect(play.deliveredFights).toBe(1);
    expect(play.missingFights).toStrictEqual([]);
    expect(player.rejectedFights).toStrictEqual([]);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test.each([[3], [4], [5], [6]])(
  'it ends a fight while the same fight is checked, with neither stopped by the other (step %i)',
  async (steps) => {
    // The situation asks for more: play, a stop, a check and a rejection meet at two places at
    // once. Only one place is tested.

    const ctx = await setupTest();
    const world = await ctx.createWorld(14);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(24_000);
    await world.stallNextRequest('laptop', steps);
    await world.passTime(5000);
    await world.settleOne();
    await world.finishStalled();
    await world.settle();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(play.missingFights).toStrictEqual([]);
    expect(play.lostFights).toBe(1);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test('it takes more play of a fight while a check of that fight is still running', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);

  const before = await world.readPlay();

  await world.stallNextCheck(4);
  await world.passTime(12_000);

  const during = await world.readPlay();

  await world.finishStalled();
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(during.deliveredXP).toBeGreaterThan(before.deliveredXP);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test.each([[4], [8], [12]])(
  'it pays for play that arrived during a check, with nothing more from the player (step %i)',
  async (steps) => {
    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(12_000);

    const before = await world.readPlay();

    await world.stallNextCheck(steps);
    await world.passTime(12_000);
    await world.dropConnection('laptop');
    await world.finishStalled();
    await world.settleOne();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(before.deliveredXP).toBeGreaterThan(0);
    expect(play.deliveredXP).toBeGreaterThan(before.deliveredXP);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test.each([[16], [17]])(
  'it counts a fight once for a device that read the progress as it settled (step %i)',
  async (steps) => {
    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.stallNextRequest('phone', steps);
    await world.signIn('phone');
    await world.settle();
    await world.finishStalled();
    await world.startFight('phone', 0);
    await world.passTime(20_000);
    await world.stopFight('phone');

    const phone = await world.readDevice('phone');

    await world.settle();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(phone.knownXP).toBe(52);
    expect(phone.notices).toStrictEqual([]);
    expect(play.deliveredFights).toBe(2);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test.each([[1], [4], [8], [12]])(
  'it pays once for a fight that two checks took at the same time (step %i)',
  async (steps) => {
    // The situation asks for more: the play is also rejected, and another fight delivered, before
    // the late check ends. That is not tested.

    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.stallNextCheck(steps);
    await world.settle();
    await world.finishStalled();
    await world.settle();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(player.items).toBeArrayOfSize(play.deliveredItems);
    expect(player.rejectedFights).toStrictEqual([]);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test('it never delivers a fight that was starting as the player signed out', async () => {
  // The situation asks for more: this holds for a start that is already on its way to the server.
  // Today that fight still lands and pays.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const before = await world.readPlay();

  await world.startFight('laptop', 0);
  await world.signOut('laptop');

  const laptop = await world.readDevice('laptop');

  await world.passTime(12_000);
  await world.signIn('laptop');
  await world.passTime(20_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(laptop.fightingAt).toBeNull();
  expect(laptop.undeliveredFights).toBe(0);
  expect(play.deliveredFights).toBe(before.deliveredFights);
  expect(play.missingFights).toStrictEqual([]);
  expect(before.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(before.deliveredXP);
});

test.each([[10], [14], [20]])(
  'it fights no more once the player ends a fight as the next one starts (step %i)',
  async (steps) => {
    // The situation asks for more: the same holds during a catch-up, and for a next fight that the tab
    // is still setting up. The simulator can reach neither moment.

    const ctx = await setupTest();
    const world = await ctx.createWorld(14);

    await world.signIn('laptop');
    await world.chooseAutoRetry('laptop', true);
    await world.startFight('laptop', 0);
    await world.passTime(24_000);
    await world.stallNextRequest('laptop', steps);
    await world.passTime(8000);
    await world.stopFight('laptop');
    await world.finishStalled();
    await world.passTime(30_000);

    const laptop = await world.readDevice('laptop');

    await world.signIn('phone');

    const phone = await world.readDevice('phone');

    await world.settle();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(laptop.fightingAt).toBeNull();
    expect(phone.fightingAt).toBeNull();
    expect(play.missingFights).toStrictEqual([]);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test.each([['change-fight'], ['claim-extra-item'], ['claim-extra-xp']] as const)(
  'it pays nothing for a fight that did not happen that way (%s)',
  async (trick) => {
    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.settle();

    const before = await world.readPlayer();

    await world.cheat('laptop', trick);
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.settle();

    const player = await world.readPlayer();

    expect(before.xp).toBe(52);
    expect(player).toStrictEqual({ ...before, rejectedFights: expect.toBeArrayOfSize(1) });
  },
);

test.each([['change-enemy'], ['change-luck'], ['claim-more-strength']] as const)(
  'it takes no fight that starts from what the player never had (%s)',
  async (trick) => {
    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.settle();

    const before = await world.readPlayer();

    await world.cheat('laptop', trick);
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.settle();

    const laptop = await world.readDevice('laptop');
    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(play.missingFights).toBeArrayOfSize(1);
    expect(laptop.undeliveredFights).toBe(0);
    expect(player).toStrictEqual(before);
  },
);

test('it pays nothing for a fight that no cleared place leads to', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFightOutOfReach('laptop');
  await world.passTime(20_000);

  const laptop = await world.readDevice('laptop');

  await world.stopFight('laptop');
  await world.settle();

  const player = await world.readPlayer();

  expect(laptop.fightingAt).not.toBeNull();
  expect(player.rejectedFights).toBeArrayOfSize(1);
  expect(player.xp).toBe(0);
});

test('it pays for a place cleared offline and for the next place it leads to', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(1000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(150_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 1);

  const next = await world.readDevice('laptop');

  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.restoreConnection('laptop');
  await world.passTime(20_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(player.clearedPlaces).toStrictEqual(play.deliveredClears);
  expect(player.clearedPlaces).toBeArrayOfSize(1);
  expect(next.fightingAt).not.toBeNull();
  expect(player.clearedPlaces).not.toContain(next.fightingAt);
  expect(play.deliveredFights).toBe(4);
  expect(play.missingFights).toStrictEqual([]);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it takes no more play than the time that has really gone by', async () => {
  // The situation asks for more: a repeat costs no time, and a fight that claims a shorter time gives
  // none back. Neither is tested. Today play over the limit ends the fight.

  const ctx = await setupTest({ offlineLimitMs: 60_000 });
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.playAhead('laptop', 100_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.deliveredPlayMs).toBeWithin(40_000, 61_000);
  expect(play.missingFights).not.toBeEmpty();
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test.each([['claim-fractional-xp'], ['claim-huge-xp'], ['claim-text-xp']] as const)(
  'it stores nothing from a delivery with an impossible number (%s)',
  async (trick) => {
    // The situation asks for more: honest fights on the same device save, and may add up past the same
    // size, and the avatar page loads. Today that device saves nothing until its tab is reopened. The
    // sum and the page are not tested.

    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.cheat('laptop', trick);
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.settle();

    const laptop = await world.readDevice('laptop');
    const refused = await world.readPlayer();

    await world.signIn('phone');

    const opened = await world.readDevice('phone');

    await world.startFight('phone', 0);

    const started = await world.readDevice('phone');

    await world.passTime(20_000);
    await world.stopFight('phone');
    await world.startFight('phone', 0);
    await world.passTime(20_000);
    await world.stopFight('phone');
    await world.settle();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(laptop.notices).toStrictEqual(['play-refused']);
    expect(refused.xp).toBe(0);
    expect(play.unplayedSteps).toBe(0);
    expect(opened.fightingAt).toBeNull();
    expect(started.knownXP).toBe(0);
    expect(play.deliveredFights).toBe(2);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test('it goes on to pay a player after two rejected fights that each claim to follow the other', async () => {
  // The situation asks for more: a fight also claims to follow another player's, and other
  // players are still paid. Neither is tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.cheat('laptop', 'claim-extra-item');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.cheat('laptop', 'follow-next-fight');
  await world.restoreConnection('laptop');
  await world.passTime(20_000);
  await world.settle();

  const rejected = await world.readPlayer();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const player = await world.readPlayer();

  expect(rejected.rejectedFights).toBeArrayOfSize(3);
  expect(rejected.xp).toBe(0);
  expect(player.rejectedFights).toStrictEqual(rejected.rejectedFights);
  expect(player.xp).toBeGreaterThan(0);
});

test('it closes a fight whose end arrived without its reward', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.cheat('laptop', 'leave-out-final-reward');
  await world.passTime(40_000);
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const play = await world.readPlay();

  await world.settle();

  const before = await world.readPlayer();

  await world.signIn('phone');
  await world.startFight('phone', 0);
  await world.passTime(20_000);
  await world.stopFight('phone');
  await world.startFight('phone', 0);
  await world.passTime(20_000);
  await world.stopFight('phone');
  await world.settle();

  const player = await world.readPlayer();

  expect(play.deliveredFights).toBe(2);
  expect(before.xp).toBe(0);
  expect(player.xp).toBeGreaterThan(0);
});

test('it stores nothing after the end of a fight', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(14);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.cheat('laptop', 'play-past-the-end');
  await world.passTime(40_000);
  await world.signIn('phone');

  const phone = await world.readDevice('phone');

  await world.startFight('phone', 0);
  await world.passTime(20_000);
  await world.stopFight('phone');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(phone.fightingAt).toBeNull();
  expect(player.rejectedFights).toStrictEqual([]);
  expect(player.xp).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
  expect(play.unplayedSteps).toBe(0);
});

test.each([['add-play'], ['read-progress'], ['reuse-fight'], ['stop-fight']] as const)(
  "it answers another player's device as if the fight did not exist (%s)",
  async (meddling) => {
    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(12_000);

    const answer = await world.meddle(meddling);

    await world.passTime(8000);

    const laptop = await world.readDevice('laptop');

    await world.stopFight('laptop');
    await world.settle();

    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(answer).toBe('no-such-fight');
    expect(laptop.fightingAt).not.toBeNull();
    expect(play.missingFights).toStrictEqual([]);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test('it shows the places a player can see, the same twice, and leaves out one they cannot', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.stallNextRequest('laptop', 8);

  const first = world.lookBeyondMap('laptop');

  await world.passTime(1000);

  const second = world.lookBeyondMap('laptop');

  await world.passTime(1000);
  await world.finishStalled();

  const [firstAnswer, secondAnswer] = await Promise.all([first, second]);

  expect(firstAnswer.asked).toBeArrayOfSize(10);

  expect(firstAnswer.shown.map((place) => place.split('/')[0])).toIncludeSameMembers(
    firstAnswer.asked.slice(0, 9),
  );

  expect(secondAnswer.shown).toStrictEqual(firstAnswer.shown);
});

test('it pays once a service that was down comes back, with nothing for anyone to put right', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.breakService();

  for (const waitMs of [
    40_000, 80_000, 150_000, 300_000, 600_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000,
    1_000_000,
  ]) {
    await world.settle();
    await world.passTime(waitMs);
  }

  const down = await world.readPlayer();

  await world.restoreService();
  await world.settle();

  const player = await world.readPlayer();

  expect(down).toStrictEqual({
    clearedPlaces: [],
    heldFights: [],
    items: [],
    level: 1,
    rejectedFights: [],
    xp: 0,
  });

  expect(player.xp).toBe(52);
});

test('it pays one player while the check of another keeps failing, then pays the other', async () => {
  // The situation asks for more: the healthy player waits no longer than usual, and the waits
  // between tries grow. Neither is measured.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);
  const other = await ctx.createWorld(34, 'other');

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await other.passTime(1000);
  await other.signIn('laptop');
  await other.startFight('laptop', 0);
  await other.passTime(20_000);
  await other.stopFight('laptop');
  await world.failNextCheck(12);
  await world.settle();

  const failed = await world.readPlayer();
  const otherPlay = await other.readPlay();
  const otherPlayer = await other.readPlayer();

  await world.passTime(60_000);
  await world.failNextCheck(12);
  await world.passTime(120_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(failed.xp).toBe(0);
  expect(otherPlay.deliveredXP).toBeGreaterThan(0);
  expect(otherPlayer.xp).toBe(otherPlay.deliveredXP);
  expect(player.heldFights).toStrictEqual([]);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays one player while the check of another hangs', async () => {
  // The situation asks for more: the healthy player waits no longer than usual, and the waits
  // between tries grow. Neither is measured.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);
  const other = await ctx.createWorld(34, 'other');

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await other.passTime(1000);
  await other.signIn('laptop');
  await other.startFight('laptop', 0);
  await other.passTime(20_000);
  await other.stopFight('laptop');
  await world.stallNextCheck(12);
  await other.settle();

  const otherPlay = await other.readPlay();
  const otherPlayer = await other.readPlayer();

  await world.finishStalled();

  const player = await world.readPlayer();

  expect(player.xp).toBe(52);
  expect(otherPlay.deliveredXP).toBeGreaterThan(0);
  expect(otherPlayer.xp).toBe(otherPlay.deliveredXP);
});

test('it pays for a fight when what the game remembered of it had gone wrong', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.settle();
  await world.spoilUnfinishedChecks();
  await world.passTime(8000);
  await world.stopFight('laptop');

  // the game read what had gone wrong, and didn't trust the answer it gave
  const first = await world.settleOne();

  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(first).toBe('check-again');
  expect(player.heldFights).toStrictEqual([]);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test.each([['busy'], ['down']] as const)(
  'it saves six offline fights in order when the first request comes back unread (%s)',
  async (reason) => {
    // The situation asks for more: a busy answer, a lost one and a wait meet in one reconnect, retries
    // slow down, and a busy server never shows as no connection. None is tested.

    const ctx = await setupTest();
    const world = await ctx.createWorld(34);

    await world.signIn('laptop');
    await world.startFight('laptop', 0);
    await world.dropConnection('laptop');
    await world.passTime(5000);
    await world.stopFight('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.startFight('laptop', 0);
    await world.passTime(20_000);
    await world.stopFight('laptop');
    await world.turnAwayNext('laptop', reason);
    await world.restoreConnection('laptop');
    await world.passTime(60_000);
    await world.settle();

    const laptop = await world.readDevice('laptop');
    const play = await world.readPlay();
    const player = await world.readPlayer();

    expect(laptop.notices).toStrictEqual([]);
    expect(play.deliveredFights).toBe(6);
    expect(play.missingFights).toStrictEqual([]);
    expect(player.rejectedFights).toStrictEqual([]);
    expect(play.deliveredXP).toBeGreaterThan(0);
    expect(player.xp).toBe(play.deliveredXP);
  },
);

test('it carries on from what the server still has after it loses two saved fights', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.keepCopy();

  const kept = await world.readPlayer();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.rollBack();

  const back = await world.readPlayer();
  const before = await world.readPlay();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const after = await world.readPlay();
  const player = await world.readPlayer();

  expect(back).toStrictEqual(kept);
  expect(after.deliveredXP).toBeGreaterThan(before.deliveredXP);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(player.xp).toBe(kept.xp + after.deliveredXP - before.deliveredXP);
});

test('it pays for what follows a fight that was paid for and cleared out', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.cleanUp();
  await world.settle();
  await world.cleanUp();
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(play.deliveredFights).toBe(3);
  expect(play.missingFights).toStrictEqual([]);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for saved play after the server stops, with nothing more from the player', async () => {
  // The situation asks for more: the same holds when the message that wakes the checker is
  // lost while the server runs. That is not tested, and the simulator itself runs the check that the
  // real server runs as it starts.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(12_000);
  await world.settle();
  await world.passTime(12_000);
  await world.closeTab('laptop');

  const oldServer = world.readCheckingServer();

  await world.restartServer();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(oldServer).toBe(1);
  expect(world.readCheckingServer()).toBe(2);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it pays for waiting play by the rules it was played under after an update', async () => {
  // The situation asks for more: new combat rules leave the old fight as it was. The
  // simulator has one engine under two names, so only new XP and loot are tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.keepCopy();
  await world.settle();

  const expected = await world.readPlayer();

  await world.rollBack();
  await world.shipUpdate('everything');
  await world.judgeByNewestRules();
  await world.settle();

  // the new rules turn down the same fights that the old ones pay for
  const byNewRules = await world.readPlayer();

  await world.rollBack();

  const waiting = await world.readPlayer();

  await world.settle();

  const player = await world.readPlayer();

  expect(expected.xp).toBeGreaterThan(0);
  expect(byNewRules.xp).toBe(0);
  expect(byNewRules.rejectedFights).toBeArrayOfSize(2);
  expect(waiting.xp).toBe(0);
  expect(waiting.rejectedFights).toStrictEqual([]);
  expect(expected.items).not.toBeEmpty();
  expect(player).toStrictEqual(expected);
});

test('it tells a tab from before an update to reload, and saves again once it has', async () => {
  // The situation asks for more: the old tab starts nothing that it cannot save. Today it still starts
  // fights, and the first one after the reload is refused too.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.shipUpdate('everything');
  await world.endOldRules();
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const old = await world.readDevice('laptop');

  await world.closeTab('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const before = await world.readPlay();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const after = await world.readPlay();
  const player = await world.readPlayer();

  expect(old.notices).toStrictEqual(['reload-needed']);
  expect(old.undeliveredFights).toBe(0);
  expect(after.deliveredFights).toBe(before.deliveredFights + 1);
  expect(after.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(after.deliveredXP);
});

test('it keeps the play of a tab that is newer than the server until the server knows it', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.closeTab('laptop');
  await world.shipUpdate('tabs');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.passTime(60_000);

  const early = await world.readDevice('laptop');

  await world.shipUpdate('everything');
  await world.passTime(120_000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(early.notices).toStrictEqual([]);
  expect(early.undeliveredFights).toBe(1);
  expect(play.deliveredFights).toBe(1);
  expect(play.missingFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it never holds a player whose places changed while they were offline, and saves again after a reload', async () => {
  // The situation asks for more: one refusal that the player is told of, and then every fight saves.
  // Today that refusal is silent, the next fight is refused too, and an open tab never saves again.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.dropConnection('laptop');
  await world.replaceSecrets();
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.restoreConnection('laptop');
  await world.closeTab('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const before = await world.readPlay();

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const after = await world.readPlay();
  const player = await world.readPlayer();

  expect(after.deliveredFights).toBe(before.deliveredFights + 1);
  expect(player.heldFights).toStrictEqual([]);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(after.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(after.deliveredXP);
});

test('it stops and says so when the fight it plays again ends before its last saved step', async () => {
  // The situation asks for more: any difference from the saved steps stops the fight and is reported.
  // Today only a fight that ends too early stops, and the report is not tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(36_000);
  await world.closeTab('laptop');

  const before = await world.readPlay();

  await world.changePastRules();
  await world.signIn('phone');
  await world.passTime(30_000);

  const after = await world.readPlay();
  const phone = await world.readDevice('phone');

  expect(phone.fightingAt).toBeNull();
  expect(phone.notices).toStrictEqual(['cannot-catch-up', 'play-refused']);
  expect(after.deliveredFights).toBe(before.deliveredFights);
  expect(after.deliveredXP).toBe(before.deliveredXP);
});

test('it plays one character of an account at a time, and says which one is playing', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);

  const duringFight = await world.chooseCharacter('laptop', 'spare');

  await world.stopFight('laptop');

  const afterFight = await world.chooseCharacter('laptop', 'spare');

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const stale = await world.readDevice('laptop');
  const stalePlay = await world.readPlay();

  await world.settle();

  const main = await world.readPlayer();
  const spare = await world.readPlayer('spare');

  expect(duringFight).toStrictEqual({ kind: 'refused', playing: 'main' });
  expect(afterFight).toStrictEqual({ kind: 'chosen' });
  expect(stale.notices).toStrictEqual(['other-character-playing']);
  expect(stale.undeliveredFights).toBe(1);
  expect(stalePlay.deliveredFights).toBe(1);
  expect(stalePlay.deliveredXP).toBeGreaterThan(0);
  expect(main.xp).toBe(stalePlay.deliveredXP);
  expect(spare.xp).toBe(0);
});

test('it saves the play of a character that lost its turn once the player goes back to it', async () => {
  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const away = await world.chooseCharacter('laptop', 'spare');

  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');

  const stale = await world.readPlay();

  await world.closeTab('laptop');

  const back = await world.chooseCharacter('laptop', 'main');

  await world.openTab('laptop');
  await world.passTime(5000);
  await world.settle();

  const play = await world.readPlay();
  const player = await world.readPlayer();

  expect(away).toStrictEqual({ kind: 'chosen' });
  expect(stale.missingFights).toBeArrayOfSize(1);
  expect(back).toStrictEqual({ kind: 'chosen' });
  expect(play.deliveredFights).toBe(2);
  expect(play.missingFights).toStrictEqual([]);
  expect(play.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(play.deliveredXP);
});

test('it keeps unsaved play through a visit by another account, and saves it when its owner is back', async () => {
  // The situation asks for more: this holds for a fight that the server already has part of, and after
  // a session that expired, and the guest signs out with no warning. Today the unsaved rest of such a
  // fight is lost, and the other two are not tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.closeTab('laptop');
  await world.restoreConnection('laptop');

  const before = await world.readPlay();

  await world.signInGuest('laptop');

  const guest = await world.readDevice('laptop');
  const duringVisit = await world.readPlay();

  await world.signOut('laptop');
  await world.signIn('laptop');
  await world.settle();

  const after = await world.readPlay();
  const player = await world.readPlayer();

  expect(before.missingFights).toBeArrayOfSize(1);
  expect(guest.isOpen).toBeTrue();
  expect(guest.undeliveredFights).toBe(0);
  expect(duringVisit.missingFights).toStrictEqual(before.missingFights);
  expect(after.missingFights).toStrictEqual([]);
  expect(after.deliveredFights).toBe(2);
  expect(after.deliveredXP).toBeGreaterThan(0);
  expect(player.xp).toBe(after.deliveredXP);
});

test('it drops the play of a deleted character, and saves the play of the next one', async () => {
  // The situation asks for more: the fight stops at the first refusal. Today it runs to its end, and
  // the player is told nothing. The fresh build of the next character is not tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.dropConnection('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);

  const offline = await world.readDevice('laptop');
  const before = await world.readPlay();

  await world.removeCharacter('main');
  await world.restoreConnection('laptop');
  await world.passTime(60_000);

  const deleted = await world.readDevice('laptop');

  await world.chooseCharacter('laptop', 'spare');
  await world.closeTab('laptop');
  await world.openTab('laptop');
  await world.startFight('laptop', 0);

  const next = await world.readDevice('laptop');

  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const play = await world.readPlay();
  const spare = await world.readPlayer('spare');

  expect(offline.undeliveredFights).toBe(1);
  expect(deleted.fightingAt).toBeNull();
  expect(deleted.undeliveredFights).toBe(0);
  expect(next.knownXP).toBe(0);
  expect(play.deliveredFights).toBe(2);
  expect(spare.xp).toBe(play.deliveredXP - before.deliveredXP);
});

test('it saves again from the start of the game after a reset and one refusal', async () => {
  // The situation asks for more: a tab left open saves after one refusal too. Today it never saves
  // again until it is reopened. The character keeps its ID here, and one with a new ID is not tested.

  const ctx = await setupTest();
  const world = await ctx.createWorld(34);

  await world.signIn('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();
  await world.closeTab('laptop');
  await world.resetAccount();

  const reset = await world.readPlayer();
  const before = await world.readPlay();

  await world.openTab('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.startFight('laptop', 0);
  await world.passTime(20_000);
  await world.stopFight('laptop');
  await world.settle();

  const after = await world.readPlay();
  const player = await world.readPlayer();

  expect(reset.xp).toBe(0);
  expect(after.deliveredFights).toBeGreaterThan(before.deliveredFights);
  expect(player.rejectedFights).toStrictEqual([]);
  expect(player.xp).toBe(after.deliveredXP - before.deliveredXP);
});
