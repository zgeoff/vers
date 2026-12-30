import { oc } from '@orpc/contract';
import {
  consentSchema,
  countSchema,
  faucetSchema,
  ledgerAnswerSchema,
  nameSchema,
  partySchema,
} from '@vers/ledger-contract';
import type { Ask, LedgerAnswer } from '@vers/ledger-contract';
import { z } from 'zod';

const burn = z.strictObject({
  kind: z.literal('burn'),
  from: partySchema,
  goods: z.strictObject({ items: z.tuple([nameSchema]), counts: z.tuple([]) }),
});

const gold = countSchema.extend({ name: z.literal('gold') });

const give = z.strictObject({
  kind: z.literal('give'),
  from: faucetSchema,
  to: partySchema,
  goods: z.strictObject({ items: z.tuple([]), counts: z.tuple([gold]) }),
});

const ask = z.strictObject({ key: nameSchema, moves: z.tuple([burn, give]) });

const result = z.union([
  ledgerAnswerSchema,
  z.strictObject({ kind: z.literal('needs-yes'), ask }),
  z.strictObject({ kind: z.literal('not-wanted') }),
]);

type Sale = LedgerAnswer | { kind: 'needs-yes'; ask: Ask } | { kind: 'not-wanted' };

const sale: z.ZodType<z.output<typeof result>, Sale> = result;

const offer = z.strictObject({
  itemID: nameSchema,
  base: nameSchema,
  price: z.int().positive(),
});

export const contract = {
  listOffers: oc
    .input(z.strictObject({ afterID: nameSchema.nullable() }))
    .output(z.strictObject({ offers: z.array(offer), nextID: nameSchema.nullable() })),
  sell: oc
    .input(z.strictObject({ itemID: nameSchema, yes: consentSchema.nullable() }))
    .output(sale),
};
