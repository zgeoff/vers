import { UserEmailSchema } from '../user/user-email-schema';

export const QA_EMAIL_DOMAIN = 'qa.versidle.com';

export const QAEmailSchema = UserEmailSchema.refine(
  (email) => email.endsWith(`@${QA_EMAIL_DOMAIN}`),
  { error: `Email is outside ${QA_EMAIL_DOMAIN}` },
);
