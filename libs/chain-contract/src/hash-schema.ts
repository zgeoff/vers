import { z } from 'zod';

export const hashSchema = z.string().regex(/^[0-9a-f]{64}$/u);
