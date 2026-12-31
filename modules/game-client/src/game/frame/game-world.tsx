import { useMemo } from 'react';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { useSavedMap } from '../../device/reads/use-saved-map';
import { useRegionGraph } from '../../map';
import { GameCanvas } from '../../rendering';
import { SceneRoot } from '../../scene';

const NO_NODES: ReadonlySet<string> = new Set();

export function GameWorld() {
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

  return (
    <GameCanvas>
      <SceneRoot />
    </GameCanvas>
  );
}
