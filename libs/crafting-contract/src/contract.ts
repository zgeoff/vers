import { oc } from '@orpc/contract';
import {
  consentSchema,
  countSchema,
  countsSchema,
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

// one line that the craft may add, with its chance in millionths
const possible = z.strictObject({
  affix: nameSchema,
  title: nameSchema,
  stat: nameSchema,
  least: z.int(),
  most: z.int(),
  chance: z.int().min(0).max(1_000_000),
});

const offer = z.strictObject({
  itemID: nameSchema,
  craft: nameSchema,
  adds: z.array(possible).min(1),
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
