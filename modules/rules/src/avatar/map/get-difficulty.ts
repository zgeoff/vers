import { findCoordinates } from './find-coordinates';

export function getDifficulty(nodeID: string): number {
  const coordinates = findCoordinates(nodeID);

  if (!coordinates) {
    throw new TypeError('Invalid node');
  }

  const [x, y] = coordinates;

  return Math.max(1, Math.min(100, (Math.abs(x) + Math.abs(y) + Math.abs(x + y)) / 2));
}
