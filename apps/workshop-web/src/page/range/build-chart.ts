import type { Estimate } from '@vers/workshop-contract';

interface Size {
  readonly width: number;
  readonly height: number;
}

export interface PlacedPoint {
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly top: number;
  readonly bottom: number;
  readonly amount: number;
  readonly margin: number;
}

interface Chart {
  // a value with no figure breaks the line, so each run of points draws on its own
  readonly runs: ReadonlyArray<ReadonlyArray<PlacedPoint>>;
  readonly points: ReadonlyArray<PlacedPoint>;
  readonly ticks: ReadonlyArray<{ readonly amount: number; readonly y: number }>;
  readonly toX: (value: number) => number;
}

export function buildChart(
  values: ReadonlyArray<number>,
  estimates: ReadonlyArray<Estimate>,
  size: Size,
): Chart {
  const first = Math.min(...values);
  const span = Math.max(...values) - first || 1;
  const axis = pickAxis(estimates);
  const height = axis.most - axis.least;
  const toX = (value: number) => ((value - first) / span) * size.width;

  const toY = (amount: number) =>
    size.height * (1 - (Math.max(axis.least, amount) - axis.least) / height);

  const runs: Array<Array<PlacedPoint>> = [[]];

  for (const [place, value] of values.entries()) {
    const estimate = estimates[place];

    if (!estimate || estimate.value === null) {
      runs.push([]);
    } else {
      runs.at(-1)?.push({
        value,
        x: toX(value),
        y: toY(estimate.value),
        top: toY(estimate.value + estimate.margin),
        bottom: toY(estimate.value - estimate.margin),
        amount: estimate.value,
        margin: estimate.margin,
      });
    }
  }

  const ticks = Array.from({ length: Math.round(height / axis.step) + 1 }, (_, index) => ({
    amount: axis.least + index * axis.step,
    y: toY(axis.least + index * axis.step),
  }));

  return { runs: runs.filter((run) => run.length > 0), points: runs.flat(), ticks, toX };
}

const TICKS = 3;

// The axis holds 0. It goes below 0 only for a figure that does, because a margin alone would give
// a share of fights a scale of its own under 0%.
function pickAxis(estimates: ReadonlyArray<Estimate>) {
  const known = estimates.flatMap((estimate) => (estimate.value === null ? [] : [estimate]));
  const highest = Math.max(0, ...known.map((estimate) => estimate.value + estimate.margin));

  const lowest = Math.min(
    0,
    ...known.map((estimate) => (estimate.value < 0 ? estimate.value - estimate.margin : 0)),
  );

  const step = pickStep((highest - lowest) / TICKS);
  const least = Math.floor(lowest / step) * step;

  return { least, most: Math.max(least + step, Math.ceil(highest / step) * step), step };
}

// the smallest of 1, 2, 5, 10, 20 … that is no smaller than the target
function pickStep(target: number): number {
  if (target <= 0) {
    return 1;
  }

  const power = 10 ** Math.floor(Math.log10(target));

  return ([1, 2, 5].find((factor) => factor * power >= target) ?? 10) * power;
}
