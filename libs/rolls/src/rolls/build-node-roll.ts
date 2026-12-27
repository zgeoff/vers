import { buildRoll } from './build-roll';
import { pickSeed } from './pick-seed';

export function buildNodeRoll(nodeKey: Uint8Array, cx: number, cy: number, mapSeed: number) {
  if (![cx, cy, mapSeed].every((value) => Number.isSafeInteger(value))) {
    throw new TypeError('Invalid node coordinates or map seed');
  }

  const position = `${cx}|${cy}|${mapSeed}`;
  const descriptor = buildRoll(nodeKey, `vers/worldmap-descriptor/v1|${position}`);

  const contentsRoll = new DataView(descriptor.buffer, descriptor.byteOffset).getUint32(0, false);

  return { seed: pickSeed(buildRoll(nodeKey, `vers/node-seed/v1|${position}`)), contentsRoll };
}
