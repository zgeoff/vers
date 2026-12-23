import { expect, test } from 'bun:test';
import { pickRunningFight } from './pick-running-fight';
import type { PlayMoment, RunningFight } from './types';

function setupTest() {
  const signedOut = {
    fightingAt: null,
    isOpen: false,
    isSignedIn: false,
    knownXP: null,
    notices: [],
    undeliveredFights: 0,
  };

  const buildMoment = (atMs: number, isOpen: boolean): PlayMoment => ({
    atMs,
    devices: { laptop: { ...signedOut, isOpen, isSignedIn: true }, phone: signedOut },
    keptPlayMs: 0,
    lostFights: 0,
  });

  const running: RunningFight = {
    atMs: 0,
    device: 'laptop',
    keptPlayMs: 0,
    lostFights: 0,
    reopenings: 0,
  };

  return { buildMoment, running };
}

test('it follows a fight while its tab is closed, whatever the player taps there', () => {
  const ctx = setupTest();

  const running = pickRunningFight(
    ctx.running,
    { device: 'laptop', kind: 'stop-fight' },
    ctx.buildMoment(1000, false),
    ctx.buildMoment(1000, false),
  );

  expect(running).toStrictEqual(ctx.running);
});

test('it counts each time the tab opens again', () => {
  const ctx = setupTest();

  const running = pickRunningFight(
    ctx.running,
    { device: 'laptop', kind: 'open-tab' },
    ctx.buildMoment(1000, false),
    ctx.buildMoment(1000, true),
  );

  expect(running).toStrictEqual({ ...ctx.running, reopenings: 1 });
});

test('it lets go of a fight that the player stops in an open tab', () => {
  const ctx = setupTest();

  const running = pickRunningFight(
    ctx.running,
    { device: 'laptop', kind: 'stop-fight' },
    ctx.buildMoment(1000, true),
    ctx.buildMoment(1000, true),
  );

  expect(running).toBeUndefined();
});

test('it keeps following a fight when the player signs in on the device they already use', () => {
  const ctx = setupTest();

  const running = pickRunningFight(
    ctx.running,
    { device: 'laptop', kind: 'sign-in' },
    ctx.buildMoment(1000, false),
    ctx.buildMoment(1000, false),
  );

  expect(running).toStrictEqual(ctx.running);
});
