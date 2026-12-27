import { expect, test } from 'bun:test';
import { collectNeighbours } from './collect-neighbours';

test.each([
  { seed: 0, node: '0_0', neighbours: ['-1_0', '-1_1', '0_-1', '0_1', '1_-1', '1_0'] },
  { seed: 1, node: '3_-4', neighbours: ['2_-4', '2_-3', '3_-5', '3_-3', '4_-5', '4_-4'] },
  {
    seed: 42,
    node: '-50_-20',
    neighbours: ['-51_-20', '-51_-19', '-50_-21', '-50_-19', '-49_-21', '-49_-20'],
  },
  { seed: 2_147_483_647, node: '1_0', neighbours: ['0_0', '0_1', '1_-1', '2_0'] },
])('it finds the same reachable neighbours as the world map for $node', (example) => {
  expect(collectNeighbours(example.seed, example.node)).toStrictEqual([...example.neighbours]);
});
