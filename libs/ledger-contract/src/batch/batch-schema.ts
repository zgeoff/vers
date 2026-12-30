import { z } from 'zod';
import { nameSchema } from '../goods/name-schema';
import { toListSchema } from '../goods/to-list-schema';
import { consentSchema } from './consent-schema';
import { movesSchema } from './moves-schema';

export const batchSchema = z.strictObject({
  key: nameSchema,
  moves: movesSchema,
  consents: toListSchema(z.array(consentSchema)),
});
