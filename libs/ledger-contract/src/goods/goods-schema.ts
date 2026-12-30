import { z } from 'zod';
import { countsSchema } from './counts-schema';
import { nameSchema } from './name-schema';

const items = z
  .array(nameSchema)
  .refine((ids) => new Set(ids).size === ids.length)
  .readonly();

export const goodsSchema = z
  .strictObject({ items, counts: countsSchema })
  .refine((goods) => goods.items.length + goods.counts.length > 0);
