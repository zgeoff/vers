import { useQuery } from '@tanstack/react-query';
import {
  buildChunkAlignedViewport,
  useRegionGraph,
  useRegionKey,
  useViewport,
} from '@vers/game-client/map';
import type { Viewport } from '@vers/worldmap';
import { REVEAL_VIEWPORT_CELL_CAP } from '@vers/worldmap';
import { useState } from 'react';
import { buildRevealedNodesQueryOptions } from '../../lib/activity/build-revealed-nodes-query-options';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import { useOfflineClearedNodeIDs } from './use-offline-cleared-node-ids';

const EMPTY_VIEWPORT: Viewport = { maxCX: 0, maxCY: 0, minCX: 0, minCY: 0 };

const EMPTY_NODE_ID_SET: ReadonlySet<string> = new Set();

interface HeldCompletedNodeIDs {
  readonly avatarID: string | undefined;
  readonly nodeIDs: ReadonlySet<string>;
}

export function useAvatarRegionGraph(): ReadonlySet<string> {
  const avatarQuery = useQuery(buildActiveAvatarQueryOptions());
  const avatarID = avatarQuery.data?.id;
  const seed = avatarQuery.data?.seed;
  const viewport = useViewport();
  const regionKey = useRegionKey();
  const optimisticClearedNodeIDs = useOfflineClearedNodeIDs(avatarID);

  // the completed set is viewport-independent, but the viewport-carrying query key re-keys the
  // query on a chunk crossing and drops its data to `undefined` for a moment; the last resolved set
  // is held beside its avatar until the new fetch lands. An avatar switch drops it immediately.
  const [heldCompleted, setHeldCompleted] = useState<HeldCompletedNodeIDs>({
    avatarID: undefined,
    nodeIDs: EMPTY_NODE_ID_SET,
  });

  // The chunk-aligned viewport keying the query is shrunk to the reveal cell cap so no canvas
  // aspect can produce a request the service would reject.
  const revealedViewport = viewport
    ? buildChunkAlignedViewport(viewport, REVEAL_VIEWPORT_CELL_CAP)
    : null;

  // the sole subscriber to the avatar's revealed-nodes query. Disabled until the camera reports a
  // viewport and the store's region belongs to the active avatar: a viewport held by another
  // avatar's region is that avatar's camera footprint, and the region switch clears it first.
  const revealedNodesQuery = useQuery({
    ...buildRevealedNodesQueryOptions(avatarID ?? '', revealedViewport ?? EMPTY_VIEWPORT),
    enabled: avatarID !== undefined && revealedViewport !== null && regionKey === avatarID,
  });

  const resolvedNodeIDs = revealedNodesQuery.data?.completedNodeIDs;

  let completedNodeIDs =
    heldCompleted.avatarID === avatarID ? heldCompleted.nodeIDs : EMPTY_NODE_ID_SET;

  if (resolvedNodeIDs !== undefined) {
    const resolved = new Set(resolvedNodeIDs);

    if (!isSameNodeIDSet(completedNodeIDs, resolved)) {
      completedNodeIDs = resolved;
    }
  }

  // adjust-state-during-render: storing the effective set beside its avatar makes React rerun the
  // render with the new state before committing, so the held set changes without a ref mutation
  if (heldCompleted.avatarID !== avatarID || heldCompleted.nodeIDs !== completedNodeIDs) {
    setHeldCompleted({ avatarID, nodeIDs: completedNodeIDs });
  }

  return useRegionGraph({ avatarID, seed, completedNodeIDs, optimisticClearedNodeIDs });
}

function isSameNodeIDSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) {
    return false;
  }

  for (const id of left) {
    if (!right.has(id)) {
      return false;
    }
  }

  return true;
}
