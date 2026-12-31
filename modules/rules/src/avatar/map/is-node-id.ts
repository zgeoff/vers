import { canEncodeMortonKey, findCellCoord } from '@vers/worldmap';

export function isNodeID(id: string): boolean {
  const coord = findCellCoord(id);

  return coord !== undefined && canEncodeMortonKey(coord);
}
