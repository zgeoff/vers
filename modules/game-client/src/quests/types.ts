import type { InferContractRouterOutputs } from '@orpc/contract';
import type { contract } from '@vers/quests-contract';

type Answers = InferContractRouterOutputs<typeof contract>;

export type ShownQuest = Answers['listQuests']['quests'][number];

// what the page hears once the player has answered the question
export type QuestAnswer =
  | Exclude<Answers['claim' | 'handIn' | 'take'], { readonly kind: 'needs-yes' }>
  | { readonly kind: 'cancelled' | 'unknown' };
