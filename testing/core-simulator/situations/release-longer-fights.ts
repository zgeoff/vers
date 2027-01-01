import { buildGoldContent, withWaves } from '@vers/rules/fixtures';
import type { World } from '../start-world';

// Restarts the game and adds content whose fights have three waves, so each lasts longer and pays
// more.
export function releaseLongerFights(world: World) {
  return world.releaseContent(withWaves(buildGoldContent(), { waveCountMin: 3, waveCountMax: 3 }));
}
