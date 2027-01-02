import type { ContentDocument } from '@vers/rules';
import type { Place } from './types';

const DIFFICULTIES = [1, 100] as const;

// Each stage of each activity against each enemy pool of the contents, at the lowest and the highest
// difficulty.
export function collectPlaces(contents: ReadonlyArray<ContentDocument>): Array<Place> {
  const places = new Map<string, Place>();

  for (const content of contents) {
    const stages = content.activities.flatMap((activity) =>
      activity.stages.map((_, index) => ({ activity: activity.id, stage: index + 1 })),
    );

    for (const stage of stages) {
      for (const pool of content.encounter.pools) {
        for (const difficulty of DIFFICULTIES) {
          const place = { ...stage, pool: pool.id, difficulty };

          places.set(JSON.stringify(place), place);
        }
      }
    }
  }

  return [...places.values()];
}
