import type { EncounterPolicy } from '@vers/fight';
import type { ContentDocument } from '../types';

type WavesPolicy = Extract<EncounterPolicy, { kind: 'waves' }>;

// the content with other numbers in each activity that sends waves
export function withWaves(
  content: ContentDocument,
  change: Partial<Omit<WavesPolicy, 'kind'>>,
): ContentDocument {
  return {
    ...content,
    activities: content.activities.map((activity) =>
      activity.encounter.kind === 'waves'
        ? { ...activity, encounter: { ...activity.encounter, ...change } }
        : activity,
    ),
  };
}
