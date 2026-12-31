import {
  WORLD_COORD_MAX,
  WORLD_COORD_MIN,
  buildRevealSources,
  collectRevealedCells,
  decodeMortonKey,
  toNodeID,
} from '@vers/worldmap';

export function collectRevealCandidates(clears: ReadonlyArray<string>): Array<string> {
  const wholeMap = {
    minCX: WORLD_COORD_MIN,
    maxCX: WORLD_COORD_MAX,
    minCY: WORLD_COORD_MIN,
    maxCY: WORLD_COORD_MAX,
  };

  return collectRevealedCells(buildRevealSources(new Set(clears)), wholeMap).map((key) =>
    toNodeID(...decodeMortonKey(key)),
  );
}
