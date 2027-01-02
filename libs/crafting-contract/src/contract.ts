import { oc } from '@orpc/contract';
import {
  consentSchema,
  countSchema,
  countsSchema,
  craftLineSchema,
  ledgerAnswerSchema,
  nameSchema,
  partySchema,
} from '@vers/ledger-contract';
import type { Ask, LedgerAnswer } from '@vers/ledger-contract';
import { z } from 'zod';

const burn = z.strictObject({
  kind: z.literal('burn'),
  from: partySchema,
  goods: z.strictObject({ items: z.tuple([]), counts: countsSchema }),
});

const craftMove = z.strictObject({
  kind: z.literal('craft'),
  by: nameSchema,
  itemID: nameSchema,
  craft: nameSchema,
  revision: nameSchema,
});

const ask = z.strictObject({ key: nameSchema, moves: z.tuple([burn, craftMove]) });

const result = z.union([
  ledgerAnswerSchema,
  z.strictObject({ kind: z.literal('needs-yes'), ask }),
  z.strictObject({ kind: z.literal('recipe-changed') }),
  z.strictObject({ kind: z.literal('does-not-fit') }),
]);

type CraftAnswer =
  | LedgerAnswer
  | { kind: 'needs-yes'; ask: Ask }
  | { kind: 'recipe-changed' }
  | { kind: 'does-not-fit' };

const craftAnswer: z.ZodType<z.output<typeof result>, CraftAnswer> = result;

const recipe = z.strictObject({
  craft: nameSchema,
  title: nameSchema,
  price: z.array(countSchema).min(1),
});

const offer = z.strictObject({
  itemID: nameSchema,
  craft: nameSchema,

  // whether the item has an empty slot
  hasRoom: z.boolean(),

  // none when the recipe can't change the item as it is
  adds: z.array(craftLineSchema),
});

export const contract = {
  listOffers: oc.input(z.strictObject({ afterID: nameSchema.nullable() })).output(
    z.strictObject({
      // names the content that the recipes are from, as the question before a craft does
      revision: nameSchema,
      recipes: z.array(recipe),
      offers: z.array(offer),
      nextID: nameSchema.nullable(),
    }),
  ),
  craft: oc
    .input(
      z.strictObject({
        itemID: nameSchema,
        craft: nameSchema,
        yes: consentSchema.nullable(),
      }),
    )
    .output(craftAnswer),
};
