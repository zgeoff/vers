import * as z from 'zod';

export const ActivityStatusSchema = z.object({ appendedHead: z.int(), status: z.string() });
