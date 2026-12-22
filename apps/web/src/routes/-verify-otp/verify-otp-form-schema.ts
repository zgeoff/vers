import * as z from 'zod';
import { VerifyOTPTypeSchema } from './verify-otp-type-schema';

export const VerifyOTPFormSchema = z.object({
  code: z.string().length(6, 'Invalid code'),
  redirect: z.string().optional(),
  target: z.string().min(1),
  type: VerifyOTPTypeSchema,
});

export type VerifyOTPFormInput = z.infer<typeof VerifyOTPFormSchema>;
