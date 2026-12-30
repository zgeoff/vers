import { openapi } from '@orpc/openapi';
import { publicRoute } from '@vers/contract-base';
import { EmailJobOutputSchema } from './email-job-output-schema';
import { SendChangeEmailNotificationInputSchema } from './send-change-email-notification-input-schema';
import { SendChangeEmailVerificationInputSchema } from './send-change-email-verification-input-schema';
import { SendExistingAccountInputSchema } from './send-existing-account-input-schema';
import { SendPasswordChangedInputSchema } from './send-password-changed-input-schema';
import { SendResetPasswordInputSchema } from './send-reset-password-input-schema';
import { SendWelcomeInputSchema } from './send-welcome-input-schema';

export const emailContract = {
  sendChangeEmailNotification: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/emails/change-email-notification',
        summary: 'Enqueue a change-email notification email',
      }),
    )
    .input(SendChangeEmailNotificationInputSchema)
    .output(EmailJobOutputSchema),

  sendChangeEmailVerification: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/emails/change-email-verification',
        summary: 'Enqueue a change-email verification email',
      }),
    )
    .input(SendChangeEmailVerificationInputSchema)
    .output(EmailJobOutputSchema),

  sendExistingAccount: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/emails/existing-account',
        summary: 'Enqueue an existing-account signup email',
      }),
    )
    .input(SendExistingAccountInputSchema)
    .output(EmailJobOutputSchema),

  sendPasswordChanged: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/emails/password-changed',
        summary: 'Enqueue a password-changed notification email',
      }),
    )
    .input(SendPasswordChangedInputSchema)
    .output(EmailJobOutputSchema),

  sendResetPassword: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/emails/reset-password',
        summary: 'Enqueue a reset-password email',
      }),
    )
    .input(SendResetPasswordInputSchema)
    .output(EmailJobOutputSchema),

  sendWelcome: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/emails/welcome',
        summary: 'Enqueue a welcome/onboarding email',
      }),
    )
    .input(SendWelcomeInputSchema)
    .output(EmailJobOutputSchema),
};

export type EmailContract = typeof emailContract;
