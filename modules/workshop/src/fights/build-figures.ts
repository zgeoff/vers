import invariant from 'tiny-invariant';
import type { DamageDone, Estimate, Sample } from '../types';

interface Series {
  readonly value: number;
  readonly deviations: Array<number>;
}

type Verdict = 'higher' | 'lower' | 'no-clear-change' | 'too-little-to-say';

export function buildFigures(first: ReadonlyArray<Sample>, second: ReadonlyArray<Sample> = first) {
  const changes: Array<{ figure: string; difference: Estimate; verdict: Verdict }> = [];
  const paired = first !== second;

  const wins = first.flatMap((sample, index) =>
    sample.end === 'won' && second[index]?.end === 'won' ? [index] : [],
  );

  const compare = (figure: string, left: Series, right: Series, minimum?: number) => {
    const leftEstimate = buildEstimate(left, minimum);
    const rightEstimate = buildEstimate(right, minimum);

    if (paired) {
      const missing = [leftEstimate, rightEstimate].find((estimate) => estimate.value === null);
      const difference = missing ?? buildDifference(left, right, minimum);

      const equal =
        left.deviations.length > 0 &&
        left.value === right.value &&
        left.deviations.every((value, index) => value === right.deviations[index]);

      const verdict = equal ? 'no-clear-change' : pickVerdict(difference);

      changes.push({ figure, difference, verdict });
    }

    return [leftEstimate, rightEstimate] as const;
  };

  const won = compare('wonPercent', buildShare(first), buildShare(second), 300 / first.length);

  const winning = (field: 'seconds' | 'lifeLeftPercent', samples: ReadonlyArray<Sample>) =>
    buildMean(
      wins.map((index) => {
        const sample = samples[index];

        invariant(sample);

        return sample[field];
      }),
    );

  const seconds = compare('secondsToWin', winning('seconds', first), winning('seconds', second));

  const life = compare(
    'lifeLeftPercent',
    winning('lifeLeftPercent', first),
    winning('lifeLeftPercent', second),
  );

  const xp = compare('xpPerHour', buildRate(first, 'xp'), buildRate(second, 'xp'));
  const drops = compare('dropsPerHour', buildRate(first, 'drops'), buildRate(second, 'drops'));

  const sources = new Map<string, Pick<DamageDone<number>, 'by' | 'from'>>();

  const collectDamage = (samples: ReadonlyArray<Sample>) =>
    samples.map((sample) => {
      const points = new Map<string, number>();

      for (const source of sample.damage) {
        const by = source.by;
        const from = source.from;
        const key = JSON.stringify([by, from]);

        sources.set(key, { by, from });
        points.set(key, source.points);
      }

      return points;
    });

  const leftDamage = collectDamage(first);
  const rightDamage = paired ? collectDamage(second) : leftDamage;

  const damage = Array.from(sources, ([key, source]) => ({
    ...source,
    estimates: compare(
      `damagePerFight${key}`,
      buildMean(leftDamage.map((values) => values.get(key) ?? 0)),
      buildMean(rightDamage.map((values) => values.get(key) ?? 0)),
    ),
  }));

  const buildSide = (index: 0 | 1) => ({
    wonPercent: won[index],
    secondsToWin: seconds[index],
    lifeLeftPercent: life[index],
    xpPerHour: xp[index],
    dropsPerHour: drops[index],
    damagePerFight: damage.map((line) => ({
      by: line.by,
      from: line.from,
      points: line.estimates[index],
    })),
  });

  return { first: buildSide(0), second: buildSide(1), bothWon: wins.length, changes };
}

function buildEstimate(series: Series & { zeroMargin?: number }, minimum?: number): Estimate {
  const value = series.value;
  const deviations = series.deviations;
  const count = deviations.length;

  if (count < 2) {
    return { value: null, reason: 'Under two fights were won' };
  }

  const squares = deviations.reduce((sum, delta) => sum + delta * delta, 0);

  // Subtracting equal rates or paired offsets can leave a few rounding units.
  const tolerance = 8 * Number.EPSILON * Math.max(1, Math.abs(value));

  if (squares <= count * tolerance ** 2) {
    const margin = minimum ?? series.zeroMargin;

    return margin === undefined
      ? { value: null, reason: 'Every observation was the same' }
      : { value, margin };
  }

  return { value, margin: 1.96 * Math.sqrt(squares / (count * (count - 1))) };
}

function buildDifference(left: Series, right: Series, minimum?: number) {
  const deviations = left.deviations.map((value, index) => {
    const other = right.deviations[index];

    invariant(other !== undefined);

    return other - value;
  });

  return buildEstimate({ value: right.value - left.value, deviations }, minimum);
}

function pickVerdict(change: Estimate): Verdict {
  if (change.value === null) {
    return 'too-little-to-say';
  }

  if (Math.abs(change.value) <= change.margin) {
    return 'no-clear-change';
  }

  return change.value > 0 ? 'higher' : 'lower';
}

function buildShare(samples: ReadonlyArray<Sample>) {
  return buildMean(samples.map((sample) => (sample.end === 'won' ? 100 : 0)));
}

function buildMean(values: Array<number>): Series {
  const initial = values[0] ?? 0;

  const value =
    initial +
    values.reduce((total, current) => total + (current - initial), 0) / (values.length || 1);

  return { value, deviations: values.map((current) => current - value) };
}

function buildRate(samples: ReadonlyArray<Sample>, field: 'xp' | 'drops') {
  const totalMs = samples.reduce((total, sample) => total + sample.chargedMs, 0);

  // Carry the rounding error forward when summing fractional drop chances.
  let total = 0;
  let correction = 0;

  for (const sample of samples) {
    const amount = sample[field] - correction;
    const next = total + amount;

    correction = next - total - amount;
    total = next;
  }

  const value = (total * 3_600_000) / totalMs;

  const deviations = samples.map(
    (sample) =>
      ((sample[field] * totalMs - total * sample.chargedMs) / totalMs) *
      ((3_600_000 * samples.length) / totalMs),
  );

  return {
    value,
    deviations,
    ...(field === 'drops' && total === 0 ? { zeroMargin: (3 * 3_600_000) / totalMs } : {}),
  };
}
