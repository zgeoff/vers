import { z } from 'zod';

export const pagePlayer = z.strictObject({ accountID: z.string().min(1), sessionID: z.null() });
