import { expect, test } from 'bun:test';
import { buildChart } from './build-chart';

test('it places each value across the chart, with its margin above and below', () => {
  const chart = buildChart(
    [
      { value: 10, estimate: { value: 3, margin: 1 } },
      { value: 20, estimate: { value: 2, margin: 1 } },
    ],
    { width: 200, height: 40 },
  );

  const points = [
    { value: 10, x: 0, y: 10, top: 0, bottom: 20, amount: 3, margin: 1 },
    { value: 20, x: 200, y: 20, top: 10, bottom: 30, amount: 2, margin: 1 },
  ];

  expect(chart).toStrictEqual({
    runs: [points],
    points,
    ticks: [
      { amount: 0, y: 40 },
      { amount: 2, y: 20 },
      { amount: 4, y: 0 },
    ],
    toX: expect.any(Function),
  });
});

test('it breaks the line at a value with no figure', () => {
  const chart = buildChart(
    [
      { value: 1, estimate: { value: 5, margin: 0 } },
      { value: 2, estimate: { value: null, reason: 'too-few' } },
      { value: 3, estimate: { value: 6, margin: 0 } },
    ],
    { width: 100, height: 50 },
  );

  expect(chart.runs.map((run) => run.map((point) => point.value))).toStrictEqual([[1], [3]]);
});

test('it draws a chart whose every figure is 0', () => {
  const chart = buildChart([{ value: 1, estimate: { value: 0, margin: 0 } }], {
    width: 100,
    height: 50,
  });

  expect(chart.points).toStrictEqual([
    { value: 1, x: 0, y: 50, top: 50, bottom: 50, amount: 0, margin: 0 },
  ]);
});
