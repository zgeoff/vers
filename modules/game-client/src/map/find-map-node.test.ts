import { expect, test } from 'bun:test';
import { buildViewportGraph } from './build-viewport-graph';
import { findMapNode } from './find-map-node';

test('it finds the same node that the map draws, far from the origin', () => {
  const graph = buildViewportGraph(7, { minCX: 64, maxCX: 127, minCY: -64, maxCY: -1 });
  const node = findMapNode(7, '90_-30');

  expect(node?.id).toBe('90_-30');
  expect(node).toStrictEqual(graph.nodes['90_-30']);
});

test('it finds nothing for an ID that names no cell', () => {
  expect(findMapNode(7, 'nowhere')).toBeUndefined();
});
