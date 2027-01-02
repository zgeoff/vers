import type { Feature, FeatureDeps } from '@vers/feature';
import { contract } from '@vers/quests-contract';
import { z } from 'zod';
import { countKills } from './count-kills';
import { createQuestCalls } from './create-quest-calls';
import type { QuestRow } from './types';

export function createQuests(deps: FeatureDeps): Feature<'quests', QuestRow, typeof contract> {
  return {
    id: 'quests',
    contract,
    rowSchema: z.strictObject({
      takenAtMs: z.int(),
      kills: z.int().nonnegative(),
      isPaid: z.boolean(),
    }),
    faucetPerDay: [
      { name: 'gold', amount: 1_000_000 },
      { name: 'wolf-hunt', amount: 1_000_000 },
    ],
    figures: ['quests/finished'],
    onReport: countKills,
    calls: createQuestCalls(deps),
  };
}
