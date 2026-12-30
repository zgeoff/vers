import { hashSchema } from '@vers/chain-contract';
import { z } from 'zod';

export const rulesFileSchema = z.strictObject({ hash: hashSchema, source: z.string() });
