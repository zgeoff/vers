import type { Logger } from '@logtape/logtape';
import {
  SendChangeEmailNotificationInputSchema,
  SendChangeEmailVerificationInputSchema,
  SendExistingAccountInputSchema,
  SendPasswordChangedInputSchema,
  SendResetPasswordInputSchema,
  SendWelcomeInputSchema,
} from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { JobFailureContext, JobQueue } from '../jobs/create-job-queue';
import { createJobQueue } from '../jobs/create-job-queue';
import { defineJobs } from '../jobs/define-jobs';
import type { JobPayloadsOf } from '../jobs/types';
import type { RunInTrace } from '../types';
import { isPastDeadline } from './is-past-deadline';
import { recordDeliveryFailure } from './metrics/record-delivery-failure';
import { recordExpiredSend } from './metrics/record-expired-send';
import type { EmailClient, EmailTemplates } from './types';

const RETRY_POLICY = { retryDelayMs: 30_000, retryLimit: 5 } as const;
const DEADLINE_RETRY_POLICY = { retryDelayMs: 15_000, retryLimit: 4 } as const;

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
  readonly clock: Clock;
  readonly emailClient: EmailClient;
  readonly file: SQLiteFile;
  readonly logger: Logger;
  readonly onError: (error: unknown) => void;
  readonly onJobFailed: (error: unknown, context: Readonly<JobFailureContext>) => void;
  readonly runInTrace: RunInTrace;
  readonly templates: EmailTemplates;
}

export function createEmailJobQueue(
  config: Readonly<CreateEmailJobQueueConfig>,
): JobQueue<EmailJobPayloads> {
  const emailClient = config.emailClient;
  const templates = config.templates;

  // Passed as an object literal, not a separately-typed variable: `createJobQueue`'s handler map
  // is a type inferred jointly with the queue defs argument, and TypeScript only carries that
  // per-job payload typing through when the literal is contextually typed at the call site.
  return createJobQueue(EMAIL_JOB_DEFS, {
    clock: config.clock,
    file: config.file,
    handlers: {
      'send-change-email-notification': async (payload, context) => {
        const email = templates.renderChangeEmailNotificationEmail();

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Your vers email address was changed',
          to: payload.to,
        });
      },
      'send-change-email-verification': async (payload, context) => {
        if (checkPastDeadline(config, 'send-change-email-verification', payload.usefulUntil)) {
          return;
        }

        const email = templates.renderChangeEmailVerificationEmail({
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
        const email = templates.renderExistingAccountEmail({ email: payload.email });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'You already have a vers account',
          to: payload.to,
        });
      },
      'send-password-changed': async (payload, context) => {
        const email = templates.renderPasswordChangedEmail({ email: payload.email });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Your vers password was changed',
          to: payload.to,
        });
      },
      'send-reset-password': async (payload, context) => {
        const email = templates.renderResetPasswordEmail({ resetURL: payload.resetURL });

        await emailClient.sendEmail({
          ...email,
          idempotencyKey: context.jobID,
          subject: 'Reset your vers password',
          to: payload.to,
        });
      },
      'send-welcome': async (payload, context) => {
        if (checkPastDeadline(config, 'send-welcome', payload.usefulUntil)) {
          return;
        }

        const email = templates.renderWelcomeEmail({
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
    onError: config.onError,
    onJobFailed: (error, context) => {
      recordDeliveryFailure();

      config.onJobFailed(error, context);
    },
    runInTrace: config.runInTrace,
  });
}

type DeadlineJobName = 'send-change-email-verification' | 'send-welcome';

function checkPastDeadline(
  config: Pick<CreateEmailJobQueueConfig, 'clock' | 'logger'>,
  queue: DeadlineJobName,
  usefulUntil: Date,
): boolean {
  if (!isPastDeadline(usefulUntil, config.clock.now())) {
    return false;
  }

  recordExpiredSend(queue);

  config.logger.warn('email skipped past its deadline', { queue, usefulUntil });

  return true;
}
