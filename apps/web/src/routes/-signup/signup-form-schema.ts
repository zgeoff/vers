import { UserEmailSchema } from '@vers/accounts-contract';
import * as z from 'zod';

export const SignupFormSchema = z.object({
  email: UserEmailSchema,
  redirectTo: z.string().optional(),
});

export type SignupFormInput = z.infer<typeof SignupFormSchema>;
