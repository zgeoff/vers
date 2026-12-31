import { expect, test } from 'bun:test';
import { isNodeID } from './is-node-id';

test.each(['0_0', '-5_7', '33554431_-33554432'])('it accepts the node %s', (id) => {
  expect(isNodeID(id)).toBe(true);
});

test.each(['', '0', '01_0', '-0_0', '2_0_0', '1.5_0', '1e3_0', '33554432_0', '0_-33554433'])(
  'it refuses %p, which names no node',
  (id) => {
    expect(isNodeID(id)).toBe(false);
  },
);
