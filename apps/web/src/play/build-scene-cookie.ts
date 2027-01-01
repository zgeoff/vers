import type { GameParts } from '@vers/game-client/game';
import { SCENE_COOKIE } from './constants';
import { pickScene } from './pick-scene';

const YEAR_S = 31_536_000;

// The game's page is one static file, and its saved copy is checked by hash, so the server tells the
// page its setting in a cookie. Null when the browser's own cookies say it already.
export function buildSceneCookie(scene: GameParts['scene'], cookies: string): string | null {
  return pickScene(cookies) === scene
    ? null
    : `${SCENE_COOKIE}=${scene}; Path=/play; Max-Age=${YEAR_S}; SameSite=Lax`;
}
