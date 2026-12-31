import type { Estimate } from '@vers/workshop-contract';

interface ChartPoint {
  readonly value: number;
  readonly estimate: Estimate;
}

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

export interface Chart {
  // a value with no figure breaks the line, so each run of points draws on its own
  readonly runs: ReadonlyArray<ReadonlyArray<PlacedPoint>>;
  readonly points: ReadonlyArray<PlacedPoint>;
  readonly ticks: ReadonlyArray<{ readonly amount: number; readonly y: number }>;
  readonly toX: (value: number) => number;
}

const TICKS = 3;

export function buildChart(points: ReadonlyArray<ChartPoint>, size: Size): Chart {
  const values = points.map((point) => point.value);
  const first = Math.min(...values);
  const span = Math.max(...values) - first || 1;

  const highest = Math.max(
    0,
    ...points.map((point) =>
      point.estimate.value === null ? 0 : point.estimate.value + point.estimate.margin,
    ),
  );

  const step = pickStep(highest / TICKS);
  const most = Math.max(step, Math.ceil(highest / step) * step);
  const toX = (value: number) => ((value - first) / span) * size.width;
  const toY = (amount: number) => size.height * (1 - Math.max(0, amount) / most);
  const runs: Array<Array<PlacedPoint>> = [[]];

  for (const point of points) {
    const estimate = point.estimate;

    if (estimate.value === null) {
      runs.push([]);
    } else {
      runs.at(-1)?.push({
        value: point.value,
        x: toX(point.value),
        y: toY(estimate.value),
        top: toY(estimate.value + estimate.margin),
        bottom: toY(estimate.value - estimate.margin),
        amount: estimate.value,
        margin: estimate.margin,
      });
    }
  }

  const ticks = Array.from({ length: Math.round(most / step) + 1 }, (_, index) => ({
    amount: index * step,
    y: toY(index * step),
  }));

  return { runs: runs.filter((run) => run.length > 0), points: runs.flat(), ticks, toX };
}

// the smallest of 1, 2, 5, 10, 20 … that is no smaller than the target
function pickStep(target: number): number {
  if (target <= 0) {
    return 1;
  }

  const power = 10 ** Math.floor(Math.log10(target));

  return ([1, 2, 5].find((factor) => factor * power >= target) ?? 10) * power;
}
