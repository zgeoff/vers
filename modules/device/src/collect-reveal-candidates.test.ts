import { expect, test } from 'bun:test';
import { collectRevealCandidates } from './collect-reveal-candidates';

test('it names the nodes around the origin and around each clear once', () => {
  const ids = collectRevealCandidates(['1_0', '8_-4', '0_0']);

  expect(ids).toHaveLength(43);
  expect(new Set(ids).size).toBe(43);
  expect(ids).toStrictEqual(expect.arrayContaining(['0_0', '3_0', '8_-4', '6_-2', '10_-6']));
  expect(['2_2', '4_0', '10_-3'].filter((id) => ids.includes(id))).toStrictEqual([]);
});

test('it names only the nodes around the origin when a clear names no node', () => {
  const ids = collectRevealCandidates(['01_0', '-0_0', '2_0_0', '33554432_0', '0_-33554433']);

  expect(new Set(ids)).toStrictEqual(
    new Set(
      [
        ['0_-2', '1_-2', '2_-2'],
        ['-1_-1', '0_-1', '1_-1', '2_-1'],
        ['-2_0', '-1_0', '0_0', '1_0', '2_0'],
        ['-2_1', '-1_1', '0_1', '1_1'],
        ['-2_2', '-1_2', '0_2'],
      ].flat(),
    ),
  );
});

test('it stops at the edge of the map', () => {
  const ids = collectRevealCandidates(['33554431_-33554432']);

  expect(ids).toContain('33554431_-33554432');
  expect(ids).not.toContain('33554432_-33554432');
  expect(ids).not.toContain('33554431_-33554433');
});
