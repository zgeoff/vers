import { useMemo } from 'react';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { useSavedMap } from '../../device/reads/use-saved-map';
import { useRegionGraph } from '../../map';

const NO_NODES: ReadonlySet<string> = new Set();

// Keeps the avatar's map up to date for every screen. It draws nothing, so the nodes are there when
// the 3D scene is off.
export function SavedMap() {
  const identity = useSavedAvatar().data?.identity;
  const nodes = useSavedMap().data;

  // the map rebuilds its projections for each new set
  const clearedIDs = useMemo(
    () => new Set((nodes ?? []).filter((node) => node.isCleared).map((node) => node.nodeID)),
    [nodes],
  );

  useRegionGraph({
    avatarID: identity?.avatarID,
    seed: identity?.mapSeed,
    completedNodeIDs: clearedIDs,
    optimisticClearedNodeIDs: NO_NODES,
  });

  return null;
}
