import { expect, test } from 'bun:test';
import { render, renderHook } from '@testing-library/react';
import { useSelectedNode } from '../map';
import { setWorldRegion } from '../map/state/set-world-region';
import { ExploreNodeFocus } from './explore-node-focus';

test('it selects a selectable node that lies beyond the part of the map on the screen', () => {
  setWorldRegion({
    regionKey: 'region-a',
    userSeed: 42,
    worldGraph: { edges: {}, nodes: {} },
    selectedNode: null,
    selectableNodeIDs: new Set(['30_-5']),
    revealSources: [],
  });

  render(<ExploreNodeFocus nodeID="30_-5" />);

  const hook = renderHook(() => useSelectedNode());

  expect(hook.result.current.node?.id).toBe('30_-5');
});

test('it leaves selection untouched for a node outside the selectable set', () => {
  setWorldRegion({
    regionKey: 'region-c',
    userSeed: 42,
    worldGraph: { edges: {}, nodes: {} },
    selectedNode: null,
    selectableNodeIDs: new Set(),
    revealSources: [],
  });

  render(<ExploreNodeFocus nodeID="30_-5" />);

  const hook = renderHook(() => useSelectedNode());

  expect(hook.result.current.node).toBeNull();
});

test('it renders nothing and leaves selection untouched for an unknown node id', () => {
  setWorldRegion({
    regionKey: 'region-b',
    userSeed: 42,
    worldGraph: { edges: {}, nodes: {} },
    selectedNode: null,
    selectableNodeIDs: new Set(['missing-node']),
    revealSources: [],
  });

  const rendered = render(<ExploreNodeFocus nodeID="missing-node" />);

  expect(rendered.container).toBeEmptyDOMElement();

  const hook = renderHook(() => useSelectedNode());

  expect(hook.result.current.node).toBeNull();
});
