import { jsonSchema } from '@vers/chain-contract';
import { z } from 'zod';

const id = z.string().min(1);

export const featureCallSchema = z.strictObject({
  feature: id,
  name: id,
  avatarID: id,
  input: jsonSchema,
});
