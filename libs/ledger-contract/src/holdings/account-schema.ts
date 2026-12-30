import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { nameSchema } from '../goods/name-schema';

export const accountSchema = z.strictObject({
  economy: nameSchema,
  counts: z.array(countSchema.extend({ grantID: nameSchema })).readonly(),
  changeNumber: z.int().nonnegative(),
});
