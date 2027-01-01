import { findCellCoord } from '@vers/worldmap';
import type { WorldMapNode } from '@vers/worldmap';
import { buildViewportGraph } from './build-viewport-graph';

// Finds a node anywhere on the map, however far it lies from the part that is on the screen.
export function findMapNode(userSeed: number, nodeID: string): WorldMapNode | undefined {
  const coord = findCellCoord(nodeID);

  if (coord === undefined) {
    return undefined;
  }

  const [cx, cy] = coord;

  return buildViewportGraph(userSeed, { minCX: cx, maxCX: cx, minCY: cy, maxCY: cy }).nodes[nodeID];
}
