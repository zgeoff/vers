import { GameCanvas } from '@vers/game-client/rendering';
import { SceneRoot } from '@vers/game-client/scene';
import { useAvatarRegionGraph } from './use-avatar-region-graph';
import { useSeedPrefetch } from './use-seed-prefetch';

export function GameWorld() {
  const revealedNodeIDs = useAvatarRegionGraph();

  useSeedPrefetch(revealedNodeIDs);

  return (
    <GameCanvas>
      <SceneRoot />
    </GameCanvas>
  );
}
