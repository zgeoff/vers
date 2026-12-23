import { expect, test } from 'bun:test';
import { isSimVersionEnded } from './is-sim-version-ended';
import { createMockSimVersionRow } from './test-utils/factories/create-mock-sim-version-row';

test.each([
  { currentEngineHash: 'hash_new', ended: false, retainedUntil: '2026-03-02', status: 'active' },
  { currentEngineHash: 'hash_new', ended: true, retainedUntil: '2026-03-01', status: 'active' },
  { currentEngineHash: 'hash_new', ended: true, retainedUntil: '2026-02-28', status: 'active' },
  { currentEngineHash: undefined, ended: true, retainedUntil: '2026-02-28', status: 'active' },
  { currentEngineHash: 'hash_old', ended: false, retainedUntil: '2026-02-28', status: 'active' },
  { currentEngineHash: 'hash_new', ended: true, retainedUntil: '2026-03-02', status: 'pruned' },
])(
  'it answers $ended for a row of hash_old that is $status until $retainedUntil when $currentEngineHash is current on 2026-03-01',
  (scenario) => {
    const row = createMockSimVersionRow({
      engineHash: 'hash_old',
      retainedUntil: new Date(scenario.retainedUntil),
      status: scenario.status,
    });

    expect(
      isSimVersionEnded(row, {
        currentEngineHash: scenario.currentEngineHash,
        now: new Date('2026-03-01'),
      }),
    ).toBe(scenario.ended);
  },
);
