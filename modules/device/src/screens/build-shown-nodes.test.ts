import { expect, test } from 'bun:test';
import { collectSelectableNodeIDs } from '@vers/worldmap';
import { buildShownNodes } from './build-shown-nodes';

test('it lets the player start what a cleared node reaches, and nothing further', () => {
  const reached = [...collectSelectableNodeIDs(1, new Set(['0_0']))].find((id) => id !== '0_0');

  const nodes = ['0_0', String(reached), '9_9'].map((id) => ({
    node: { kind: 'revealed-node', id, seed: '00', contentsRoll: 1 } as const,
    record: id === '0_0' ? { shape: 1, starts: 1, isCleared: true } : undefined,
  }));

  const shown = buildShownNodes(1, nodes);

  expect(
    shown.map((node) => ({ isCleared: node.isCleared, canStart: node.canStart })),
  ).toStrictEqual([
    { isCleared: true, canStart: true },
    { isCleared: false, canStart: true },
    { isCleared: false, canStart: false },
  ]);
});
