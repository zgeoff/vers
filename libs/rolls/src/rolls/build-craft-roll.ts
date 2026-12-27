import { buildRoll } from './build-roll';
import { formatName } from './format-name';

export function buildCraftRoll(craftKey: Uint8Array, craft: string): Uint8Array {
  return buildRoll(craftKey, `vers/craft-roll/v1|${formatName(craft)}`);
}
