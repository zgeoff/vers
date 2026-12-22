import { expect, test } from 'bun:test';
import { runShrink } from './run-shrink';

test('it keeps only the steps that the failure needs', async () => {
  const kept = await runShrink(['walk', 'drop', 'eat', 'sleep', 'reopen'], (candidate) =>
    Promise.resolve(candidate.includes('drop') && candidate.includes('reopen')),
  );

  expect(kept).toStrictEqual(['drop', 'reopen']);
});

test('it drops every step when the failure needs none', async () => {
  const kept = await runShrink(['walk', 'drop', 'eat'], () => Promise.resolve(true));

  expect(kept).toStrictEqual([]);
});
