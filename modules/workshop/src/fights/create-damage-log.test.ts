import { expect, test } from 'bun:test';
import { createDamageLog } from './create-damage-log';

test('it keeps a skill apart from the effect that has its name', () => {
  const bear = {
    id: 'group-0-enemy-0',
    kind: 'bear',
    level: 1,
    lifeMilli: 1000,
    maxLifeMilli: 1000,
    next: { skillID: 'frost', progressPerMille: 0, readyAtMs: null },
    effects: [],
  };

  const log = createDamageLog(['frost/chance', 'frost/damage'], () => [bear]);
  const hit = { id: 1, by: bear.id, to: 'avatar-0', skill: 'frost', damageMilli: 2000 };
  const lost = { lostMilli: 2000, leftMilli: 5000 };

  log.onMoment({ atUs: 0, kind: 'enemies-arrived', group: 0 });
  log.onMoment({ atUs: 1, kind: 'hit-finished', hit, lost });
  log.onMoment({ atUs: 2, kind: 'hit-finished', hit, lost });

  log.onMoment({
    atUs: 3,
    kind: 'hurt',
    by: bear.id,
    to: 'avatar-0',
    effect: 'frost',
    lost: { lostMilli: 500, leftMilli: 500 },
  });

  expect(log.collectDamage()).toStrictEqual([
    { by: 'bear', from: 'skill/frost', lostMilli: 4000 },
    { by: 'bear', from: 'frost', lostMilli: 500 },
  ]);
});
