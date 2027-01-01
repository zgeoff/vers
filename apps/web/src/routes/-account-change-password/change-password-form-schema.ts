import { PasswordSchema } from '@vers/accounts-contract';
import * as z from 'zod';
import { ConfirmPasswordSchema } from '../../lib/validation/confirm-password-schema';

export const ChangePasswordFormSchema = z
  .object({ currentPassword: PasswordSchema })
  .and(ConfirmPasswordSchema);
