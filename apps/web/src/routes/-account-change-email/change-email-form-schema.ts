import { UserEmailSchema } from '@vers/accounts-contract';
import * as z from 'zod';

export const ChangeEmailFormSchema = z.object({ email: UserEmailSchema });
