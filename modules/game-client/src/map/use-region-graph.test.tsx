import { expect, test } from 'bun:test';
import { renderHook } from '@testing-library/react';
import { toNodeID } from '@vers/worldmap';
import { useSelectableNodeIDs } from './state/use-selectable-node-ids';
import { useSelectedNode } from './state/use-selected-node';
import { useWorldGraph } from './state/use-world-graph';
import { useRegionGraph } from './use-region-graph';

function setupTest() {
  const noNodes: ReadonlySet<string> = new Set();

  const hook = renderHook(
    (input: Parameters<typeof useRegionGraph>[0]) => ({
      revealed: useRegionGraph(input),
      selectable: useSelectableNodeIDs(),
      selected: useSelectedNode().node,
      graph: useWorldGraph(),
    }),
    {
      initialProps: {
        avatarID: 'a',
        seed: 111,
        completedNodeIDs: noNodes,
        optimisticClearedNodeIDs: noNodes,
      },
    },
  );

  return { ...hook, noNodes };
}

test("it builds an avatar's region, selects its origin and reveals the nodes around it", () => {
  const ctx = setupTest();
  const originID = toNodeID(0, 0);

  expect(ctx.result.current.selected).toStrictEqual(
    ctx.result.current.graph.nodes[originID] ?? null,
  );

  expect([...ctx.result.current.selectable]).toStrictEqual([originID]);
  expect(ctx.result.current.revealed.has(originID)).toBeTrue();
});

test('it lets the player select past a node cleared on this device, and reveals no more for it', () => {
  const ctx = setupTest();
  const before = ctx.result.current.revealed;

  ctx.rerender({
    avatarID: 'a',
    seed: 111,
    completedNodeIDs: ctx.noNodes,
    optimisticClearedNodeIDs: new Set([toNodeID(0, 0)]),
  });

  expect(ctx.result.current.selectable.size).toBeGreaterThan(1);
  expect(ctx.result.current.revealed).toStrictEqual(before);
});

test('it selects the origin of the new region when the avatar changes', () => {
  const ctx = setupTest();
  const first = ctx.result.current.selected;

  ctx.rerender({
    avatarID: 'b',
    seed: 222,
    completedNodeIDs: ctx.noNodes,
    optimisticClearedNodeIDs: ctx.noNodes,
  });

  expect(ctx.result.current.selected).toStrictEqual(
    ctx.result.current.graph.nodes[toNodeID(0, 0)] ?? null,
  );

  expect(ctx.result.current.selected).not.toStrictEqual(first);
});
