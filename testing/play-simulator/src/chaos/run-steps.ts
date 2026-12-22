import type { DeviceName, PlayWorld, Step } from '../types';
import { collectViolations } from './collect-violations';
import { runStep } from './run-step';

export async function runSteps(
  world: PlayWorld,
  steps: ReadonlyArray<Step>,
): Promise<ReadonlyArray<string>> {
  await world.signIn('laptop');

  for (const step of steps) {
    await runStep(world, step);
  }

  const device = await bringToRest(world);
  const violations = await readViolations(world, device);

  if (violations.length > 0) {
    return violations;
  }

  // the device and the game agree on the player only if the next fight is accepted and paid too
  const before = await world.readPlayer();
  const playBefore = await world.readPlay();

  await world.startFight(device, 0);

  const started = await world.readDevice(device);

  await world.passTime(30_000);

  await bringToRest(world);

  const after = await readViolations(world, device);
  const ended = await world.readDevice(device);
  const playAfter = await world.readPlay();

  return [
    ...after,
    ...(ended.undeliveredFights > 0
      ? [`${ended.undeliveredFights} fights never left the device`]
      : []),
    ...(started.fightingAt === null ? ['the player could not start another fight'] : []),
    ...(started.knownXP !== null && started.knownXP !== before.xp
      ? [`the device showed ${started.knownXP} XP and the game had ${before.xp}`]
      : []),
    ...(playAfter.deliveredFights <= playBefore.deliveredFights
      ? ['the next fight was never delivered']
      : []),
  ];
}

// longer than the longest wait between two tries at sending play
const DELIVERY_WAIT_MS = 6 * 60_000;

async function bringToRest(world: PlayWorld): Promise<DeviceName> {
  const phone = await world.readDevice('phone');

  const device = phone.isSignedIn ? 'phone' : 'laptop';

  await world.restoreConnection('laptop');
  await world.restoreConnection('phone');
  await world.signIn(device);
  await world.openTab(device);
  await world.passTime(1000);
  await world.stopFight(device);
  await world.passTime(DELIVERY_WAIT_MS);
  await world.settle();

  return device;
}

async function readViolations(
  world: PlayWorld,
  device: DeviceName,
): Promise<ReadonlyArray<string>> {
  return collectViolations({
    device: await world.readDevice(device),
    play: await world.readPlay(),
    player: await world.readPlayer(),
  });
}
