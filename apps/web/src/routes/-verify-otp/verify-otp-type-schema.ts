import { VerificationTypeSchema } from '@vers/contract-verification';
import type * as z from 'zod';

// the account's own 2FA setup page confirms a `2fa-setup` code, against the signed-in player
export const VerifyOTPTypeSchema = VerificationTypeSchema.exclude(['2fa-setup']);

export type VerifyOTPType = z.infer<typeof VerifyOTPTypeSchema>;
