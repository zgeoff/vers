import { oc } from '@orpc/contract';
import { z } from 'zod';
import { chainsAnswerSchema } from './chains/chains-answer-schema';
import { chainsSchema } from './chains/chains-schema';
import { fightSchema } from './fight/fight-schema';
import { proofSchema } from './fight/proof-schema';
import { rulesFileSchema } from './rules-file-schema';

export const contract = {
  play: oc.input(fightSchema).output(proofSchema),
  playChains: oc
    .input(z.strictObject({ rulesFile: rulesFileSchema, chains: chainsSchema }))
    .output(chainsAnswerSchema),
};
