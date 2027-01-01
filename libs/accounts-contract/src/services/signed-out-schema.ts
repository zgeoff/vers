import { z } from 'zod';

export const signedOutSchema = z.strictObject({ kind: z.literal('signed-out') });
