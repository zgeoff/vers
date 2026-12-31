import { SceneBackdrop } from '@vers/game-client/scene';
import { lazy, memo } from 'react';

interface GameCanvasMountProps {
  readonly gameRenderer?: boolean;
}

const LazyGameWorld = lazy(async () => {
  const module = await import('./game-world');

  return { default: module.GameWorld };
});

const MemoizedGameWorld = memo(LazyGameWorld);

export function GameCanvasMount(props: Readonly<GameCanvasMountProps>) {
  return <SceneBackdrop world={(props.gameRenderer ?? true) ? <MemoizedGameWorld /> : null} />;
}
