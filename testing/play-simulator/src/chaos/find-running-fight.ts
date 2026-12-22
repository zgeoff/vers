import type { PlayMoment, RunningFight } from './types';

export function findRunningFight(moment: Readonly<PlayMoment>): RunningFight | undefined {
  const device = moment.devices.phone.isSignedIn ? 'phone' : 'laptop';
  const view = moment.devices[device];

  return view.isSignedIn && view.fightingAt !== null
    ? {
        atMs: moment.atMs,
        device,
        keptPlayMs: moment.keptPlayMs,
        lostFights: moment.lostFights,
        reopenings: 0,
      }
    : undefined;
}
