import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { nameSchema } from '../goods/name-schema';
import { toListSchema } from '../goods/to-list-schema';

const heldCount = countSchema.extend({ grantID: nameSchema });

export const accountSchema = z.strictObject({
  economy: nameSchema,
  counts: toListSchema(z.array(heldCount)),
  changeNumber: z.int().nonnegative(),
});
