import type { ReactNode } from 'react';
import { Scene } from '../map';
import { useSceneState } from '../rendering';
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
