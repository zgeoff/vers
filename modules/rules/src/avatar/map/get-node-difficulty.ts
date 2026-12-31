import { getDifficulty, toCellCoord } from '@vers/worldmap';

export function getNodeDifficulty(nodeID: string): number {
  const [cx, cy] = toCellCoord(nodeID);

  return Math.max(1, getDifficulty(cx, cy));
}
