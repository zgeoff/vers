import { expect, test } from 'bun:test';
import { buildChart } from './build-chart';

test('it places each value across the chart, with its margin above and below', () => {
  const chart = buildChart(
    [10, 20],
    [
      { value: 3, margin: 1 },
      { value: 2, margin: 1 },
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

test('it takes the axis below 0 for a figure that is', () => {
  const chart = buildChart(
    [1, 2],
    [
      { value: 2, margin: 0 },
      { value: -1, margin: 1 },
    ],
    { width: 100, height: 40 },
  );

  const points = [
    { value: 1, x: 0, y: 0, top: 0, bottom: 0, amount: 2, margin: 0 },
    { value: 2, x: 100, y: 30, top: 20, bottom: 40, amount: -1, margin: 1 },
  ];

  expect(chart).toStrictEqual({
    runs: [points],
    points,
    ticks: [
      { amount: -2, y: 40 },
      { amount: 0, y: 20 },
      { amount: 2, y: 0 },
    ],
    toX: expect.any(Function),
  });
});

test('it breaks the line at a value with no figure', () => {
  const chart = buildChart(
    [1, 2, 3],
    [
      { value: 1, margin: 0 },
      { value: null, reason: 'too-few' },
      { value: 0, margin: 0 },
    ],
    { width: 100, height: 40 },
  );

  const left = { value: 1, x: 0, y: 0, top: 0, bottom: 0, amount: 1, margin: 0 };
  const right = { value: 3, x: 100, y: 40, top: 40, bottom: 40, amount: 0, margin: 0 };

  expect([chart.runs, chart.points]).toStrictEqual([
    [[left], [right]],
    [left, right],
  ]);
});

test('it draws a chart whose every figure is 0', () => {
  const chart = buildChart([1], [{ value: 0, margin: 0 }], { width: 100, height: 50 });
  const points = [{ value: 1, x: 0, y: 50, top: 50, bottom: 50, amount: 0, margin: 0 }];

  expect(chart).toStrictEqual({
    runs: [points],
    points,
    ticks: [
      { amount: 0, y: 50 },
      { amount: 1, y: 0 },
    ],
    toX: expect.any(Function),
  });
});
