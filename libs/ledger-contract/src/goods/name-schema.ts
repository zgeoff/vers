import { z } from 'zod';

export const nameSchema = z
  .string()
  .min(1)
  .regex(/^[^\uD800-\uDFFF]+$/u);
