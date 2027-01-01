import { GameCanvas } from '../../rendering';
import { SceneRoot } from '../../scene';

export function GameWorld() {
  return (
    <GameCanvas>
      <SceneRoot />
    </GameCanvas>
  );
}
