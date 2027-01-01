import type { StatRow } from '../../avatar';
import { formatAmount } from '../items/format-amount';
import type { ContentWords } from '../items/types';
import { formatDamage } from './format-damage';
import type { Build } from './types';

const LIFE = 'fight/life';
const DAMAGE = 'fight/damage';

// A row for each stat that either build has, with life, damage and attack time first. The running
// fight's side is null while no fight runs.
export function buildStatRows(
  next: Build,
  running: Build | null,
  stats: ContentWords['stats'],
): ReadonlyArray<StatRow> {
  const buildRow = (label: string, format: (build: Build) => string): StatRow => ({
    label,
    next: format(next),
    running: running && format(running),
  });

  const given = new Set([...next.lines, ...(running?.lines ?? [])].map((line) => line.stat));

  const others = stats.filter(
    (stat) => given.has(stat.stat) && ![LIFE, DAMAGE].includes(stat.stat),
  );

  return [
    buildRow(pickLabel(stats, LIFE, 'life'), formatLife),
    buildRow(pickLabel(stats, DAMAGE, 'damage'), formatBuildDamage),
    buildRow('Attack time', (build) => `${(build.skills[0]?.attackMs ?? 0) / 1000} s`),
    ...others.map((stat) =>
      buildRow(pickLabel(stats, stat.stat, stat.stat), (build) =>
        formatTotal(calculateTotal(build, stat.stat), stat.unit),
      ),
    ),
  ];
}

// content need not title a stat that nothing in it gives, and every fighter has life and damage
function pickLabel(stats: ContentWords['stats'], name: string, untitled: string) {
  const title = stats.find((stat) => stat.stat === name)?.title ?? untitled;

  return `${title.slice(0, 1).toUpperCase()}${title.slice(1)}`;
}

// the fight never starts an avatar with less
const LEAST_LIFE = 1;

// rounded up, as the fight shows it
function formatLife(build: Build) {
  return `${Math.max(LEAST_LIFE, Math.ceil(calculateTotal(build, LIFE) / 1000))}`;
}

function calculateTotal(build: Build, stat: string) {
  return build.lines
    .filter((line) => line.stat === stat)
    .reduce((total, line) => total + line.amount, 0);
}

function formatBuildDamage(build: Build) {
  const skill = build.skills[0] ?? { leastMilli: 0, mostMilli: 0 };

  return formatDamage(skill, calculateTotal(build, DAMAGE));
}

// no total counts below nothing in a fight
function formatTotal(amount: number, unit: ContentWords['stats'][number]['unit']) {
  return formatAmount(Math.max(0, amount), unit);
}
