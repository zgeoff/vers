import { match } from 'ts-pattern';
import type { PlayWorld, Step } from '../types';

export function runStep(world: PlayWorld, step: Step): Promise<void> {
  return match(step)
    .with({ kind: 'choose-auto-retry' }, (choice) =>
      world.chooseAutoRetry(choice.device, choice.isOn),
    )
    .with({ kind: 'close-tab' }, (close) => world.closeTab(close.device))
    .with({ kind: 'crash-tab' }, (crash) => world.crashTabAfterSaves(crash.device, crash.saves))
    .with({ kind: 'drop-connection' }, (drop) => world.dropConnection(drop.device))
    .with({ kind: 'lose-reply' }, (lose) => world.loseNextReply(lose.device))
    .with({ kind: 'open-tab' }, (open) => world.openTab(open.device))
    .with({ kind: 'pass-time' }, (pass) => world.passTime(pass.durationMs))
    .with({ kind: 'restore-connection' }, (restore) => world.restoreConnection(restore.device))
    .with({ kind: 'settle' }, () => world.settle())
    .with({ kind: 'settle-one' }, async () => {
      await world.settleOne();
    })
    .with({ kind: 'sign-in' }, (signIn) => world.signIn(signIn.device))
    .with({ kind: 'sign-out' }, (signOut) => world.signOut(signOut.device))
    .with({ kind: 'start-fight' }, (start) => world.startFight(start.device, start.place))
    .with({ kind: 'stop-fight' }, (stop) => world.stopFight(stop.device))
    .exhaustive();
}
