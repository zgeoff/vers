import type { TestRun } from './types';

export function countTests(run: TestRun, outcome: 'errors?' | 'fail' | 'pass' | 'skip') {
  const summary = new RegExp(String.raw`^\s*(?<count>\d+) ${outcome}$`, 'mu').exec(run.output);

  return Number(summary?.groups?.['count'] ?? 0);
}
