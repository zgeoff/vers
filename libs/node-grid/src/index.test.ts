import { expect, test } from 'bun:test';
import { collectRevealCandidates, readRevealableNode } from './index';

test('it includes the origin and overlapping clear discs once', () => {
  const clears = new Set(['1_0', '8_-4', '0_0']);

  const ids = collectRevealCandidates(clears);

  expect(ids).toHaveLength(43);
  expect(new Set(ids).size).toBe(43);

  for (const id of ids) {
    expect(
      readRevealableNode(id, (nearby) => nearby.some((source) => clears.has(source))),
    ).not.toBeNull();
  }

  expect(readRevealableNode('2_-2', () => false)).toStrictEqual({ x: 2, y: -2 });
  expect(readRevealableNode('2_1', () => false)).toBeNull();
});

test('it clips both axes and rejects malformed clears and targets', () => {
  const invalid = ['01_0', '-0_0', '2_0_0', '33554432_0', '0_-33554433'];

  expect(collectRevealCandidates(invalid)).toStrictEqual(collectRevealCandidates([]));

  for (const id of invalid) {
    expect(readRevealableNode(id, () => true)).toBeNull();
  }

  const edge = '33554431_-33554432';
  const ids = collectRevealCandidates([edge]);

  expect(ids).toContain(edge);
  expect(ids).not.toContain('33554432_-33554432');
  expect(ids).not.toContain('33554431_-33554433');
});
