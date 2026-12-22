import type { DeviceName, DeviceView, PlayWorld, Step } from '../types';
import { collectAwayViolations } from './collect-away-violations';
import { collectViolations } from './collect-violations';
import { findRunningFight } from './find-running-fight';
import { isRetryOnAfter } from './is-retry-on-after';
import { pickRunningFight } from './pick-running-fight';
import { runStep } from './run-step';
import type { PlayMoment, RunningFight } from './types';

export async function runSteps(
  world: PlayWorld,
  steps: ReadonlyArray<Step>,
): Promise<ReadonlyArray<string>> {
  await world.signIn('laptop');

  const watched = await runWatchedSteps(world, steps);
  const rest = await bringToRest(world);

  const device = rest.device;

  const atRest = await readViolations(world, device);
  const play = await world.readPlay();

  const violations = [
    ...watched.violations,
    ...collectAwayViolationsAtRest(watched, rest.viewBeforeStop, play.keptPlayMs),
    ...atRest,
  ];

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

interface WatchedPlay {
  readonly atMs: number;
  readonly isRetryOn: boolean;
  readonly running: RunningFight | undefined;
  readonly violations: ReadonlyArray<string>;
}

async function runWatchedSteps(world: PlayWorld, steps: ReadonlyArray<Step>): Promise<WatchedPlay> {
  const violations: Array<string> = [];
  let atMs = 0;
  let isRetryOn = false;
  let running: RunningFight | undefined;

  let before = await readMoment(world, atMs);

  for (const step of steps) {
    await runStep(world, step);

    atMs += step.kind === 'pass-time' ? step.durationMs : 0;

    const after = await readMoment(world, atMs);

    const seen = findRunningFight(after);

    running = pickRunningFight(running, step, before, after);

    if (running !== undefined && seen !== undefined) {
      violations.push(...collectAwayViolations(running, after));

      running = seen;
    }

    isRetryOn = isRetryOnAfter(isRetryOn, step, before, after);
    before = after;
  }

  return { atMs, isRetryOn, running, violations };
}

async function readMoment(world: PlayWorld, atMs: number): Promise<PlayMoment> {
  const laptop = await world.readDevice('laptop');
  const phone = await world.readDevice('phone');
  const play = await world.readPlay();

  return { atMs, devices: { laptop, phone }, keptPlayMs: play.keptPlayMs };
}

// time that the last tab stays open before the player stops the fight
const LAST_TAB_MS = 1000;

// longer than the longest wait between two tries at sending play
const DELIVERY_WAIT_MS = 6 * 60_000;

interface Rest {
  readonly device: DeviceName;
  readonly viewBeforeStop: DeviceView;
}

async function bringToRest(world: PlayWorld): Promise<Rest> {
  const phone = await world.readDevice('phone');

  const device = phone.isSignedIn ? 'phone' : 'laptop';

  await world.restoreConnection('laptop');
  await world.restoreConnection('phone');
  await world.signIn(device);
  await world.openTab(device);
  await world.passTime(LAST_TAB_MS);

  const viewBeforeStop = await world.readDevice(device);

  await world.stopFight(device);
  await world.passTime(DELIVERY_WAIT_MS);
  await world.settle();

  return { device, viewBeforeStop };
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

// a fight that a loss may have ended is owed nothing unless the last tab shows it running
function collectAwayViolationsAtRest(
  watched: Readonly<WatchedPlay>,
  viewBeforeStop: Readonly<DeviceView>,
  keptPlayMs: number,
): ReadonlyArray<string> {
  const running = watched.running;

  if (running === undefined || (viewBeforeStop.fightingAt === null && !watched.isRetryOn)) {
    return [];
  }

  return collectAwayViolations(
    { ...running, reopenings: running.reopenings + 1 },
    { atMs: watched.atMs + LAST_TAB_MS, keptPlayMs },
  );
}
