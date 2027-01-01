import * as z from 'zod';

// where a sign-in page sends the player once they're signed in
export const ReturnSearchSchema = z.object({ redirect: z.string().optional() });
