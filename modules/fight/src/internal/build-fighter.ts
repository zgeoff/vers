import invariant from 'tiny-invariant';
import type { EnemySetup, FighterSetup } from '../types';
import type { Fighter } from './types';

export function buildFighter(
  setup: FighterSetup,
  id: string,
  enemy?: EnemySetup,
  condition?: number,
): Fighter {
  invariant(Number.isSafeInteger(setup.level) && setup.level >= 0, 'Invalid level');
  invariant(!enemy || (Number.isSafeInteger(enemy.xp) && enemy.xp >= 0), 'Invalid XP');
  invariant(setup.skills.length > 0 && setup.skills.length <= 20, 'Expected 1 to 20 skills');

  const skills = setup.skills.map((skill) => {
    invariant(/^[A-Za-z0-9_-]+$/u.test(skill.id) && skill.id !== 'none', 'Invalid skill ID');

    invariant(
      Number.isInteger(skill.attackMs) && skill.attackMs >= 25 && skill.attackMs <= 7_200_000,
      'Invalid attack time',
    );

    invariant(
      Number.isInteger(skill.leastMilli) &&
        Number.isInteger(skill.mostMilli) &&
        skill.leastMilli >= 0 &&
        skill.leastMilli <= skill.mostMilli &&
        skill.mostMilli <= 1_000_000_000_000,
      'Invalid damage',
    );

    return { ...skill };
  });

  const sums = new Map<string, number>();

  for (const line of setup.lines) {
    const stat = line.stat;
    const amount = line.amount;

    invariant(isAmount(amount), 'Invalid stat line');

    const sum = (sums.get(stat) ?? 0) + amount;

    invariant(Number.isSafeInteger(sum), 'Inexact stat sum');

    sums.set(stat, sum);
  }

  for (const [stat, sum] of sums) {
    invariant(isAmount(sum), 'Invalid stat total');

    if (stat !== 'fight/damage') {
      sums.set(stat, Math.max(0, sum));
    }
  }

  const maxLifeMilli = Math.max(1000, sums.get('fight/life') ?? 0);

  sums.set('fight/life', maxLifeMilli);

  const lifeMilli = condition ?? maxLifeMilli;

  invariant(
    Number.isInteger(lifeMilli) && lifeMilli >= 1 && lifeMilli <= maxLifeMilli,
    'Invalid starting life',
  );

  return {
    id,
    side: enemy ? 1 : 0,
    kind: enemy?.kind ?? 'avatar',
    level: setup.level,
    xp: enemy?.xp ?? 0,
    skills,
    stats: sums,
    maxLifeMilli,
    lifeMilli,
    hears: true,
    copies: [],
    skill: 0,
    readyAtUs: null,
    use: null,
  };
}

function isAmount(amount: number) {
  return Number.isInteger(amount) && amount >= -1_000_000_000_000 && amount <= 1_000_000_000_000;
}
