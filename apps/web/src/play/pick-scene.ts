import type { GameParts } from '@vers/game-client/game';
import { SCENE_COOKIE } from './constants';

// Reads whether to draw the 3D scene from a browser's cookies. The page reads it with no connection.
export function pickScene(cookies: string): GameParts['scene'] {
  return cookies.split('; ').includes(`${SCENE_COOKIE}=off`) ? 'off' : 'on';
}
