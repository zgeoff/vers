import type { Range } from '../state';

const STEPS = 7;
const LEAST_WIDTH = 10;

// From half the number to twice it, so its own value sits inside the range.
export function buildStartRange(path: string, value: number): Range {
  const from = Math.floor(Math.min(value / 2, value * 2));
  const to = Math.max(Math.ceil(Math.max(value / 2, value * 2)), from + LEAST_WIDTH);

  return { path, from, to, steps: STEPS };
}
