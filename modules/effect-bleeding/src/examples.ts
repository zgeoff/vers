import { buildExampleFight } from '@vers/fight';
import type { ExampleFight } from '@vers/fight';

export function examples(): ReadonlyArray<ExampleFight> {
  return [
    buildExampleFight({
      name: 'a wolf bleeds out before the last blow',
      avatar: [
        { stat: 'bleeding/chance', amount: 1_000_000 },
        { stat: 'bleeding/damage', amount: 1400 },
      ],
      encounter: {
        kind: 'waves',
        groups: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -10_000 }] }]],
      },
    }),
  ];
}
