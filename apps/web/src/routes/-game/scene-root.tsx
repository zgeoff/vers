import { Scene } from '@vers/game-client/map';
import { useSceneState } from '@vers/game-client/rendering';
import type { ReactNode } from 'react';
import { RespiteScene } from './respite-scene';

export function SceneRoot(): ReactNode {
  const scene = useSceneState((state) => state.scene);

  if (scene === 'worldmap') {
    return <Scene />;
  }

  if (scene === 'respite') {
    return <RespiteScene />;
  }

  return null;
}
