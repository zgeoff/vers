import { NameSchema, UsernameSchema } from '@vers/accounts-contract';
import * as z from 'zod';
import { ConfirmPasswordSchema } from '../../lib/validation/confirm-password-schema';

export const OnboardingFormSchema = z
  .object({
    name: NameSchema,
    redirectTo: z.string().optional(),
    rememberMe: z.boolean().default(false),
    username: UsernameSchema,
  })
  .and(ConfirmPasswordSchema);
