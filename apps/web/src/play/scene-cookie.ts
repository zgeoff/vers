import type { GameParts } from '@vers/game-client/game';

type SceneSetting = GameParts['scene'];

const NAME = 'vers-scene';
const YEAR_S = 31_536_000;

// The game's page is one static file, and its saved copy is checked by hash, so the server tells the
// page its setting in a cookie. The page reads it again with no connection.
export function buildSceneCookie(scene: SceneSetting): string {
  return `${NAME}=${scene}; Path=/play; Max-Age=${YEAR_S}; SameSite=Lax`;
}

export function pickScene(cookies: string): SceneSetting {
  return cookies.split('; ').includes(`${NAME}=off`) ? 'off' : 'on';
}
