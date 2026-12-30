import { z } from 'zod';
import { receiptSchema } from './receipt-schema';

export const doneSchema = z.strictObject({ kind: z.literal('done'), moved: receiptSchema });
