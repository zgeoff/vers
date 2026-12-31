import { ignoreRejection } from '@zgeoff/std';
import { flushSync } from 'react-dom';
import type { SceneContribution } from '../../rendering';
import { buildSceneTransitionTypes, getSceneState, resolveSceneState } from '../../rendering';

// Shows the next screen in a view transition whose types say how the scene changes. A browser that
// can't type a transition shows it at once.
export function runSceneTransition(next: SceneContribution, update: () => void) {
  if (!hasTypedTransitions()) {
    update();

    return;
  }

  const previous = getSceneState();

  const transition = document.startViewTransition({
    types: buildSceneTransitionTypes(previous, resolveSceneState([next], previous)),
    update: () => {
      flushSync(update);
    },
  });

  ignoreRejection(transition.ready, 'the next transition skips one that still runs');
  ignoreRejection(transition.finished, 'a screen that breaks reports its own fault');
}

function hasTypedTransitions() {
  return (
    'startViewTransition' in document && CSS.supports('selector(:active-view-transition-type(a))')
  );
}
