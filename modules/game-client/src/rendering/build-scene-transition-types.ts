import { isSceneSwap } from './is-scene-swap';
import type { SceneState } from './types';

export function buildSceneTransitionTypes(previous: SceneState, next: SceneState): Array<string> {
  const types: Array<string> = [];

  if (isSceneSwap(previous, next)) {
    types.push('scene-swap');
  }

  if (next.presentation !== previous.presentation) {
    types.push(`to-${next.presentation}`);
  }

  if (types.length === 0) {
    types.push('same-scene');
  }

  return types;
}
