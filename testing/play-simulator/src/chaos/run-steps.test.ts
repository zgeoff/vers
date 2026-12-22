import { expect, onTestFinished, test } from 'bun:test';
import { createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { createCurrentCodeWorld } from '../current-code/create-current-code-world';
import { createSimulatedServer } from '../current-code/create-simulated-server';
import { runSteps } from './run-steps';

async function setupTest() {
  const databaseURL = await createDatabaseFromTemplate();
  const server = await createSimulatedServer(databaseURL);

  onTestFinished(() => server.stop());

  // under this world seed, the first fight at the first place is won after 66 seconds
  const world = await createCurrentCodeWorld(server, 34);

  return { world };
}

test('it settles an earlier fight before a later one at another place', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 70_000, kind: 'pass-time' },
    { kind: 'settle' },
    { durationMs: 30_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'start-fight', place: 1 },
    { durationMs: 30_000, kind: 'pass-time' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it pays a fight once when the fight is checked in pieces', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 40_000, kind: 'pass-time' },
    { kind: 'settle' },
    { durationMs: 30_000, kind: 'pass-time' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it keeps the play of a fight that the player leaves early', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 18_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'stop-fight' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it keeps the play of a fight that starts before the game has caught up', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 40_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'stop-fight' },
    { device: 'laptop', kind: 'close-tab' },
    { device: 'laptop', kind: 'drop-connection' },
    { device: 'laptop', kind: 'open-tab' },
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 30_000, kind: 'pass-time' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it pays once for play that is sent again after a lost answer', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 64_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'lose-reply' },
    { durationMs: 30_000, kind: 'pass-time' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it delivers fights played offline in the order they were played', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 5000, kind: 'pass-time' },
    { device: 'laptop', kind: 'stop-fight' },
    { device: 'laptop', kind: 'drop-connection' },
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 150_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'restore-connection' },
    { durationMs: 20_000, kind: 'pass-time' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it keeps offline fights that the browser closed on before they were sent', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 18_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'stop-fight' },
    { device: 'laptop', kind: 'drop-connection' },
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 40_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'close-tab' },
    { device: 'laptop', kind: 'restore-connection' },
    { device: 'laptop', kind: 'open-tab' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it earns for the time away what the same time open would', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', isOn: true, kind: 'choose-auto-retry' },
    { device: 'laptop', kind: 'start-fight', place: 0 },
    { durationMs: 18_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'drop-connection' },
    { durationMs: 20_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'close-tab' },
    { durationMs: 600_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'restore-connection' },
    { device: 'laptop', kind: 'open-tab' },
    { durationMs: 30_000, kind: 'pass-time' },
  ]);

  expect(violations).toStrictEqual([]);
});

test('it earns for the time away when the tab died between a fight and the next one', async () => {
  const ctx = await setupTest();

  const violations = await runSteps(ctx.world, [
    { device: 'laptop', isOn: true, kind: 'choose-auto-retry' },
    { device: 'laptop', kind: 'start-fight', place: 0 },

    // the 26th save is the one that ends the first fight
    { device: 'laptop', kind: 'crash-tab', saves: 26 },
    { durationMs: 480_000, kind: 'pass-time' },
    { device: 'laptop', kind: 'open-tab' },
  ]);

  expect(violations).toStrictEqual([]);
});
