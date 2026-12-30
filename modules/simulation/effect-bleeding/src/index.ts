import { defineEffect } from '@vers/fight';
import type { Answer, FightView, FighterID } from '@vers/fight';

type Wound = Readonly<{
  readonly by: FighterID;
  readonly tickMilli: number;
  readonly ticksLeft: number;
}>;

export function createBleeding() {
  return defineEffect<'bleeding', Wound>({
    id: 'bleeding',
    stats: ['bleeding/chance', 'bleeding/damage'],
    start: { by: '', tickMilli: 0, ticksLeft: 0 },
    react: (wound, event, view) => {
      if (event.kind === 'woke') {
        return tick(wound, view);
      }

      if (event.kind !== 'hit-finished' || event.hit.to !== view.self) {
        return null;
      }

      const by = event.hit.by;

      if (view.roll('open') >= view.readStat(by, 'bleeding/chance')) {
        return null;
      }

      const state = { by, tickMilli: view.readStat(by, 'bleeding/damage'), ticksLeft: 8 };

      return wound.ticksLeft > 0 ? { state } : { state, wakeAfterUs: 500_000 };
    },
  });
}

function tick(wound: Wound, view: FightView): Answer<Wound> {
  const state = { ...wound, ticksLeft: wound.ticksLeft - 1 };

  const moves = [
    { kind: 'hurt', to: view.self, by: wound.by, amountMilli: wound.tickMilli },
  ] as const;

  return state.ticksLeft > 0 ? { state, moves, wakeAfterUs: 500_000 } : { state, moves };
}
