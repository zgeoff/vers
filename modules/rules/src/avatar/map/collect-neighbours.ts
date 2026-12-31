import { collectNodeEdges, findEdgeNeighbourID, toCellCoord } from '@vers/worldmap';

export function collectNeighbours(mapSeed: number, nodeID: string): Array<string> {
  const [cx, cy] = toCellCoord(nodeID);

  return collectNodeEdges(mapSeed, cx, cy).flatMap(
    (edge) => findEdgeNeighbourID(edge, nodeID) ?? [],
  );
}
