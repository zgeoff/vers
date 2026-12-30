import { z } from 'zod';
import { countsSchema } from './counts-schema';
import { nameSchema } from './name-schema';
import { toListSchema } from './to-list-schema';

const items = z.array(nameSchema).refine((ids) => new Set(ids).size === ids.length);

export const goodsSchema = z
  .strictObject({ items: toListSchema(items), counts: countsSchema })
  .refine((goods) => goods.items.length + goods.counts.length > 0);
