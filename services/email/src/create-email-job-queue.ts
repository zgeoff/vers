import {
  SendChangeEmailNotificationInputSchema,
  SendChangeEmailVerificationInputSchema,
  SendExistingAccountInputSchema,
  SendPasswordChangedInputSchema,
  SendResetPasswordInputSchema,
  SendWelcomeInputSchema,
} from '@vers/accounts-contract';
import type { EmailClient } from '@vers/email';
import {
  renderChangeEmailNotificationEmail,
  renderChangeEmailVerificationEmail,
  renderExistingAccountEmail,
  renderPasswordChangedEmail,
  renderResetPasswordEmail,
  renderWelcomeEmail,
} from '@vers/email';
import type { JobFailureContext, JobPayloadsOf, JobQueue } from '@vers/jobs';
import { createJobQueue, defineJobs } from '@vers/jobs';
import type { ServiceContext } from '@vers/service-runtime';
import { isPastDeadline } from './is-past-deadline';
import { recordDeliveryFailure } from './metrics/record-delivery-failure';
import { recordExpiredSend } from './metrics/record-expired-send';

const RETRY_POLICY = {
  deadLetter: true,
  retryBackoff: true,
  retryDelay: 30,
  retryLimit: 5,
} as const;

const DEADLINE_RETRY_POLICY = {
  deadLetter: true,
  expireInSeconds: 60,
  retryBackoff: true,
  retryDelay: 15,
  retryLimit: 4,
} as const;

export const EMAIL_JOB_DEFS = defineJobs({
  'send-change-email-notification': {
    ...RETRY_POLICY,
    schema: SendChangeEmailNotificationInputSchema,
  },
  'send-change-email-verification': {
    ...DEADLINE_RETRY_POLICY,
    schema: SendChangeEmailVerificationInputSchema,
  },
  'send-existing-account': { ...RETRY_POLICY, schema: SendExistingAccountInputSchema },
  'send-password-changed': { ...RETRY_POLICY, schema: SendPasswordChangedInputSchema },
  'send-reset-password': { ...RETRY_POLICY, schema: SendResetPasswordInputSchema },
  'send-welcome': { ...DEADLINE_RETRY_POLICY, schema: SendWelcomeInputSchema },
});

export type EmailJobPayloads = JobPayloadsOf<typeof EMAIL_JOB_DEFS>;

export interface CreateEmailJobQueueConfig {
  readonly connectionString: string;
  readonly emailClient: EmailClient;
  readonly logger: ServiceContext['logger'];

  readonly onError?: (error: Error) => void;

  readonly onJobFailed?: (error: unknown, context: Readonly<JobFailureContext>) => void;
}

export function createEmailJobQueue(
  config: Readonly<CreateEmailJobQueueConfig>,
): JobQueue<EmailJobPayloads> {
  const emailClient = config.emailClient;
  const logger = config.logger;

  // Passed as an object literal, not a separately-typed variable: `createJobQueue`'s handler map
  // is a type inferred jointly with the queue defs argument, and TypeScript only carries that
  // per-job payload typing through when the literal is contextually typed at the call site.
  return createJobQueue(EMAIL_JOB_DEFS, {
    connectionString: config.connectionString,
    handlers: {
      'send-change-email-notification': async (payload, context) => {
        const email = renderChangeEmailNotificationEmail();

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Your vers email address was changed',
          to: payload.to,
        });
      },
      'send-change-email-verification': async (payload, context) => {
        if (checkPastDeadline(logger, 'send-change-email-verification', payload.usefulUntil)) {
          return;
        }

        const email = renderChangeEmailVerificationEmail({
          newEmail: payload.newEmail,
          verificationCode: payload.verificationCode,
          verificationURL: payload.verificationURL,
        });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Verify your new vers email address',
          to: payload.to,
        });
      },
      'send-existing-account': async (payload, context) => {
        const email = renderExistingAccountEmail({ email: payload.email });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'You already have a vers account',
          to: payload.to,
        });
      },
      'send-password-changed': async (payload, context) => {
        const email = renderPasswordChangedEmail({ email: payload.email });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Your vers password was changed',
          to: payload.to,
        });
      },
      'send-reset-password': async (payload, context) => {
        const email = renderResetPasswordEmail({ resetURL: payload.resetURL });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Reset your vers password',
          to: payload.to,
        });
      },
      'send-welcome': async (payload, context) => {
        if (checkPastDeadline(logger, 'send-welcome', payload.usefulUntil)) {
          return;
        }

        const email = renderWelcomeEmail({
          verificationCode: payload.verificationCode,
          verificationURL: payload.verificationURL,
        });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Welcome to vers — verify your account',
          to: payload.to,
        });
      },
    },
    onJobFailed: (error, context) => {
      recordDeliveryFailure();
      (config.onJobFailed ?? printJobFailure)(error, context);
    },
    ...(config.onError !== undefined && { onError: config.onError }),
  });
}

type DeadlineJobName = 'send-change-email-verification' | 'send-welcome';

function checkPastDeadline(
  logger: ServiceContext['logger'],
  queue: DeadlineJobName,
  usefulUntil: Date,
): boolean {
  if (!isPastDeadline(usefulUntil)) {
    return false;
  }

  recordExpiredSend(queue);

  logger.warn('email skipped past its deadline', { queue, usefulUntil });

  return true;
}

function printJobFailure(error: unknown, context: Readonly<JobFailureContext>): void {
  console.error('[@vers/service-email] job failed', { err: error, ...context });
}
