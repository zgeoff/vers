import { css, cx } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { useSceneState } from '../rendering';

const container = css({
  inset: '0',
  position: 'fixed',
  transition: 'opacity',
  transitionDuration: 'normal',
  // its own view-transition group so the live canvas keeps rendering through a route transition
  // instead of freezing into the root snapshot
  viewTransitionName: 'game-canvas',
  zIndex: '[-1]',
});

const ambient = css({ opacity: '[0.4]' });
const placeholder = css({ display: '[block]', height: '[100%]', width: '[100%]' });

interface SceneBackdropProps {
  // an empty canvas stands in for a world that the app turned off
  readonly world: ReactNode;
}

export function SceneBackdrop(props: Readonly<SceneBackdropProps>) {
  const isAmbient = useSceneState((state) => state.presentation === 'ambient');

  return (
    <div className={cx(container, isAmbient && ambient)}>
      {props.world === null ? (
        <canvas className={placeholder} />
      ) : (
        <Suspense fallback={null}>{props.world}</Suspense>
      )}
    </div>
  );
}
