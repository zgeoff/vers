import { z } from 'zod';

// what the seller was last asked to agree to for an item, under the item's ID
const draft = z.strictObject({
  kind: z.literal('draft'),
  listingID: z.string(),
  price: z.int().positive(),
});

// a row that the players share, under the listing's ID, which is its hold's ID too
const listing = z.strictObject({
  kind: z.enum(['open', 'sold', 'ran-out', 'closed']),
  sellerID: z.string(),
  itemID: z.string(),
  price: z.int().positive(),
  endsAtMs: z.int(),
});

export const rowSchema = z.union([draft, listing]);
