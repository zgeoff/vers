import type { z } from 'zod';
import type { chainsAnswerSchema } from './chains/chains-answer-schema';
import type { chainsSchema } from './chains/chains-schema';
import type { fightSchema } from './fight/fight-schema';
import type { proofSchema } from './fight/proof-schema';

export type SentFight = z.output<typeof fightSchema>;

export type SentChains = z.output<typeof chainsSchema>;

export type SentChainsAnswer = z.output<typeof chainsAnswerSchema>;

export type SentProof = z.output<typeof proofSchema>;
