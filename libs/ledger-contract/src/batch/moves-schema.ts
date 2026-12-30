import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { goodsSchema } from '../goods/goods-schema';
import { nameSchema } from '../goods/name-schema';
import { partySchema } from '../goods/party-schema';
import { toListSchema } from '../goods/to-list-schema';
import { faucetSchema } from './faucet-schema';
import { termsSchema } from './terms-schema';

const moveSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('burn'), from: partySchema, goods: goodsSchema }),
  z.strictObject({
    kind: z.literal('give'),
    from: z.union([partySchema, faucetSchema]),
    to: partySchema,
    goods: goodsSchema,
  }),
  z.strictObject({
    kind: z.literal('craft'),
    by: nameSchema,
    itemID: nameSchema,
    craft: nameSchema,
    revision: nameSchema,
  }),
  z.strictObject({
    kind: z.literal('hold'),
    holdID: nameSchema,
    owner: partySchema,
    itemID: nameSchema,
    terms: termsSchema,
  }),
  z.strictObject({
    kind: z.literal('sell'),
    holdID: nameSchema,
    itemID: nameSchema,
    to: nameSchema,
    price: countSchema,
  }),
  z.strictObject({ kind: z.literal('release'), holdID: nameSchema }),
]);

export const movesSchema = toListSchema(z.array(moveSchema).min(1).max(100));
