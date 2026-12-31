import type { RevealSource, Viewport } from '@vers/worldmap';
import {
  buildRevealSources,
  collectRevealedCells,
  collectSelectableNodeIDs,
  decodeMortonKey,
  toNodeID,
} from '@vers/worldmap';
import { useEffect, useRef, useState } from 'react';
import { buildViewportGraph } from './build-viewport-graph';
import { setCompletedNodeProjections } from './state/set-completed-node-projections';
import { setWorldRegion } from './state/set-world-region';
import { useViewport } from './state/use-viewport';
import { buildChunkAlignedViewport } from './utils/build-chunk-aligned-viewport';

const INITIAL_VIEWPORT: Viewport = { maxCX: 24, maxCY: 24, minCX: -24, minCY: -24 };

const EMPTY_NODE_ID_SET: ReadonlySet<string> = new Set();

interface RegionGraphInput {
  readonly avatarID: string | undefined;
  readonly seed: number | undefined;

  // each set keeps its identity while its nodes stay the same
  readonly completedNodeIDs: ReadonlySet<string>;
  readonly optimisticClearedNodeIDs: ReadonlySet<string>;
}

interface PublishedRevealedNodeIDs {
  readonly avatarID: string | undefined;
  readonly nodeIDs: ReadonlySet<string>;
}

export function useRegionGraph(input: RegionGraphInput): ReadonlySet<string> {
  const avatarID = input.avatarID;
  const seed = input.seed;
  const completedNodeIDs = input.completedNodeIDs;
  const optimisticClearedNodeIDs = input.optimisticClearedNodeIDs;
  const viewport = useViewport();
  const previousAvatarIDRef = useRef<string | undefined>(undefined);
  const previousViewportRef = useRef<null | Viewport>(null);
  const previousCompletedNodeIDsRef = useRef<null | ReadonlySet<string>>(null);
  const previousOptimisticClearedNodeIDsRef = useRef<null | ReadonlySet<string>>(null);

  const [publishedRevealed, setPublishedRevealed] = useState<PublishedRevealedNodeIDs>({
    avatarID: undefined,
    nodeIDs: EMPTY_NODE_ID_SET,
  });

  useEffect(() => {
    if (avatarID === undefined || seed === undefined) {
      return;
    }

    const isAvatarSwitch = previousAvatarIDRef.current !== avatarID;

    previousAvatarIDRef.current = avatarID;

    // The region rebuilds from the chunk-aligned viewport and is kept by reference while that
    // alignment holds, so the rendered node and edge lists change only when a pan crosses a chunk
    // boundary, not on every cell-granular camera move.
    const regionViewport =
      isAvatarSwitch || viewport === null ? INITIAL_VIEWPORT : buildChunkAlignedViewport(viewport);

    const regionUnchanged =
      !isAvatarSwitch && isSameViewport(previousViewportRef.current, regionViewport);

    // When the region itself hasn't moved, only recompute the completed-set projections, and only
    // when the completed set or the optimistic-cleared set actually changed — not on every
    // cell-granular viewport update the free camera reports while panning.
    if (regionUnchanged) {
      if (
        completedNodeIDs === previousCompletedNodeIDsRef.current &&
        optimisticClearedNodeIDs === previousOptimisticClearedNodeIDsRef.current
      ) {
        return;
      }

      previousCompletedNodeIDsRef.current = completedNodeIDs;
      previousOptimisticClearedNodeIDsRef.current = optimisticClearedNodeIDs;

      const sources = buildRevealSources(completedNodeIDs);
      const selectableSource = buildSelectableSource(completedNodeIDs, optimisticClearedNodeIDs);

      setCompletedNodeProjections(collectSelectableNodeIDs(seed, selectableSource), sources);

      setPublishedRevealed({
        avatarID,
        nodeIDs: collectRevealedNodeIDs(sources, regionViewport),
      });

      return;
    }

    previousViewportRef.current = regionViewport;
    previousCompletedNodeIDsRef.current = completedNodeIDs;
    previousOptimisticClearedNodeIDsRef.current = optimisticClearedNodeIDs;

    const worldGraph = buildViewportGraph(seed, regionViewport);
    const originNode = worldGraph.nodes[toNodeID(0, 0)] ?? null;
    const sources = buildRevealSources(completedNodeIDs);
    const selectableSource = buildSelectableSource(completedNodeIDs, optimisticClearedNodeIDs);

    setWorldRegion({
      regionKey: avatarID,
      userSeed: seed,
      worldGraph,
      selectedNode: originNode,
      selectableNodeIDs: collectSelectableNodeIDs(seed, selectableSource),
      revealSources: sources,
    });

    setPublishedRevealed({ avatarID, nodeIDs: collectRevealedNodeIDs(sources, regionViewport) });
  }, [avatarID, seed, viewport, completedNodeIDs, optimisticClearedNodeIDs]);

  // the frontier state still holds the outgoing avatar's nodes until the effect republishes for the
  // incoming avatar; gating on the projection's avatar keeps a switch from prefetching the wrong
  // avatar's coordinates during the transition render
  return avatarID === publishedRevealed.avatarID ? publishedRevealed.nodeIDs : EMPTY_NODE_ID_SET;
}

function isSameViewport(previous: null | Viewport, next: Viewport): boolean {
  return (
    previous !== null &&
    previous.minCX === next.minCX &&
    previous.maxCX === next.maxCX &&
    previous.minCY === next.minCY &&
    previous.maxCY === next.maxCY
  );
}

function buildSelectableSource(
  completedNodeIDs: ReadonlySet<string>,
  optimisticClearedNodeIDs: ReadonlySet<string>,
): ReadonlySet<string> {
  return optimisticClearedNodeIDs.size === 0
    ? completedNodeIDs
    : new Set([...completedNodeIDs, ...optimisticClearedNodeIDs]);
}

function collectRevealedNodeIDs(
  sources: ReadonlyArray<RevealSource>,
  viewport: Viewport,
): ReadonlySet<string> {
  const nodeIDs = new Set<string>();

  for (const key of collectRevealedCells(sources, viewport)) {
    const [cx, cy] = decodeMortonKey(key);

    nodeIDs.add(toNodeID(cx, cy));
  }

  return nodeIDs;
}
