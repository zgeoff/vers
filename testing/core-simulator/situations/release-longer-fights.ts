import { buildGoldContent } from '@vers/rules/fixtures';
import type { World } from '../start-world';

// Restarts the game and adds content whose fights have three waves, so each lasts longer and pays
// more.
export function releaseLongerFights(world: World) {
  const content = buildGoldContent();
  const encounter = content.encounter;
  const tuning = { ...encounter.tuning, waveCountMin: 3, waveCountMax: 3 };

  return world.releaseContent({ ...content, encounter: { ...encounter, tuning } });
}
