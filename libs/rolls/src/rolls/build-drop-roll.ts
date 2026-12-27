import { buildRoll } from './build-roll';
import { formatName } from './format-name';

export function buildDropRoll(stageKey: Uint8Array, dropNumber: number, name: string): Uint8Array {
  if (!Number.isSafeInteger(dropNumber) || dropNumber < 0) {
    throw new TypeError('Invalid drop number');
  }

  return buildRoll(stageKey, `vers/drop-roll/v1|${dropNumber}|${formatName(name)}`);
}
