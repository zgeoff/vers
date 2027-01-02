import { expect, test } from 'bun:test';
import { pickWorldKind } from './pick-world-kind';

test.each([
  [3, false, 'offline'],
  [4, false, 'online'],
  [5, false, 'online'],
  [3, true, 'online'],
] as const)(
  'it plays seed %i with processes %p in a world that is %s',
  (seed, hasProcesses, kind) => {
    expect(pickWorldKind(seed, hasProcesses)).toBe(kind);
  },
);
