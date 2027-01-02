import type { Viewport } from '@vers/worldmap';
import { CHUNK_SIZE, WORLD_COORD_MAX, WORLD_COORD_MIN } from '@vers/worldmap';

export function buildChunkAlignedViewport(viewport: Viewport): Viewport {
  return {
    minCX: Math.max(WORLD_COORD_MIN, toChunkStart(viewport.minCX)),
    maxCX: Math.min(WORLD_COORD_MAX, toChunkStart(viewport.maxCX) + CHUNK_SIZE - 1),
    minCY: Math.max(WORLD_COORD_MIN, toChunkStart(viewport.minCY)),
    maxCY: Math.min(WORLD_COORD_MAX, toChunkStart(viewport.maxCY) + CHUNK_SIZE - 1),
  };
}

function toChunkStart(cell: number): number {
  return Math.floor(cell / CHUNK_SIZE) * CHUNK_SIZE;
}
