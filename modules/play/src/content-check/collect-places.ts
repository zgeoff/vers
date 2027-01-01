import type { ContentDocument } from '@vers/rules';
import type { Place } from './types';

const DIFFICULTIES = [1, 100] as const;

// Each activity against each enemy pool of the contents, at the lowest and the highest difficulty.
export function collectPlaces(contents: ReadonlyArray<ContentDocument>): Array<Place> {
  const places = new Map<string, Place>();

  for (const content of contents) {
    for (const activity of content.activities) {
      for (const pool of content.encounter.pools) {
        for (const difficulty of DIFFICULTIES) {
          const place = { activity: activity.id, pool: pool.id, difficulty };

          places.set(JSON.stringify(place), place);
        }
      }
    }
  }

  return [...places.values()];
}
