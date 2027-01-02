import type { EncounterPolicy } from '@vers/fight';
import type { ContentDocument } from '../types';

type WavesPolicy = Extract<EncounterPolicy, { kind: 'waves' }>;

// the content with other numbers in each stage that sends waves
export function withWaves(
  content: ContentDocument,
  change: Partial<Omit<WavesPolicy, 'kind'>>,
): ContentDocument {
  const changeStage = (policy: EncounterPolicy) =>
    policy.kind === 'waves' ? { ...policy, ...change } : policy;

  return {
    ...content,
    activities: content.activities.map((activity) => {
      const [first, ...rest] = activity.stages;

      return {
        ...activity,
        stages: [changeStage(first), ...rest.map((policy) => changeStage(policy))],
      };
    }),
  };
}
