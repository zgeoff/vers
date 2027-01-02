import { oc } from '@orpc/contract';
import { consentSchema, ledgerAnswerSchema, movesSchema, nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const questInput = z.strictObject({ questID: nameSchema });

const taskSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('kills'),
    amount: z.int().positive(),

    // since the player took the quest, and never over the amount
    kills: z.int().nonnegative(),
  }),
  z.strictObject({
    kind: z.literal('hand-in'),
    amount: z.int().positive(),

    // the counted thing to bring, and the one that the quest gives so that it drops
    name: nameSchema,
    mark: nameSchema.nullable(),
  }),
]);

const questSchema = z.strictObject({
  questID: nameSchema,
  title: nameSchema,
  gold: z.int().positive(),
  state: z.enum(['open', 'taken', 'paid']),
  task: taskSchema,
});

const refusedSchema = z.strictObject({
  kind: z.enum(['no-such-quest', 'not-finished', 'not-taken']),
});

const questsSchema = z.strictObject({ quests: z.array(questSchema) });

// done once the ledger gave the quest's mark, and taken for a quest that has none
const takenSchema = z.union([
  ledgerAnswerSchema,
  z.strictObject({ kind: z.enum(['no-such-quest', 'taken']) }),
]);

const askSchema = z.strictObject({ key: nameSchema, moves: movesSchema });
const needsYesSchema = z.strictObject({ kind: z.literal('needs-yes'), ask: askSchema });
const claimedSchema = z.union([ledgerAnswerSchema, refusedSchema]);
const handedInSchema = z.union([ledgerAnswerSchema, needsYesSchema, refusedSchema]);
const handInInput = questInput.extend({ yes: consentSchema.nullable() });

export const contract = {
  listQuests: oc.input(z.strictObject({})).output(questsSchema),
  take: oc.input(questInput).output(takenSchema),
  claim: oc.input(questInput).output(claimedSchema),
  handIn: oc.input(handInInput).output(handedInSchema),
};
