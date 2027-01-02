import { oc } from '@orpc/contract';
import {
  buildItemSchema,
  consentSchema,
  countSchema,
  ledgerAnswerSchema,
  movesSchema,
  nameSchema,
  toListSchema,
} from '@vers/ledger-contract';
import { z } from 'zod';

const ask = z.strictObject({ key: nameSchema, moves: movesSchema });
const needsYes = z.strictObject({ kind: z.literal('needs-yes'), ask });
const price = countSchema.shape.amount;
const item = buildItemSchema(nameSchema);
const cursor = nameSchema.nullable();
const yes = consentSchema.nullable();

// it sold, it ran out, or its seller took it back
const gone = z.strictObject({ kind: z.literal('gone') });
const cannotTrade = z.strictObject({ kind: z.literal('cannot-trade') });
const done = z.strictObject({ kind: z.literal('done') });
const unknown = z.strictObject({ kind: z.literal('unknown') });
const offer = z.strictObject({ listingID: nameSchema, item, price, endsAtMs: z.int() });

const ownListing = offer.extend({
  // `closed` is a listing that the game can't sell, because it lost the time in which it was made
  state: z.enum(['open', 'sold', 'ran-out', 'closed']),
});

const offers = toListSchema(z.array(offer));
const listings = toListSchema(z.array(ownListing));

export const contract = {
  browse: oc
    .input(z.strictObject({ afterID: cursor }))
    .output(z.strictObject({ offers, nextID: cursor })),

  // the caller's own listings, and for a week those that ended
  readMine: oc.input(z.strictObject({})).output(z.strictObject({ listings })),
  putUp: oc
    .input(z.strictObject({ itemID: nameSchema, price, yes }))
    .output(z.union([ledgerAnswerSchema, needsYes, cannotTrade])),
  buy: oc
    .input(z.strictObject({ listingID: nameSchema, yes }))
    .output(z.union([ledgerAnswerSchema, needsYes, gone])),
  takeBack: oc
    .input(z.strictObject({ listingID: nameSchema }))
    .output(z.union([done, unknown, gone])),
};
