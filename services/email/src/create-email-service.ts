import { createEmailClient } from '@vers/email';
import { JOB_QUEUE_STOP_TIMEOUT_MS } from '@vers/jobs';
import type { JobQueue } from '@vers/jobs';
import { createService, reportUnexpectedError } from '@vers/service-runtime';
import type { Service } from '@vers/service-runtime';
import type { BackgroundWork } from '@zgeoff/std';
import { createBackgroundWork } from '@zgeoff/std';
import { buildEmailRouter } from './build-router';
import { createEmailJobQueue } from './create-email-job-queue';
import type { EmailJobPayloads } from './create-email-job-queue';
import { envShape } from './env-shape';

interface CreateEmailServiceConfig {
  readonly queueConnectionString?: string;
}

interface EmailResources {
  readonly background: BackgroundWork;
  readonly queue: JobQueue<EmailJobPayloads>;
  readonly stopSignal: AbortSignal;
}

export type EmailService = Service<typeof envShape, EmailResources>;

export function createEmailService(config: CreateEmailServiceConfig = {}): Promise<EmailService> {
  return createService({
    allowedIssuers: ['app-web'],
    createRouter: (runtime, resources) =>
      buildEmailRouter({
        background: resources.background,
        logger: runtime.logger,
        queue: resources.queue,
        stopSignal: resources.stopSignal,
      }),
    envShape,
    name: 'service-email',
    onBoot: (resources) => resources.queue.drain(),
    resources: async (runtime, scope) => {
      const stopping = new AbortController();

      const background = createBackgroundWork({
        onError: (error, label) => {
          runtime.logger.error('email background work failed', { error, label });

          reportUnexpectedError(error);
        },
      });

      const queue = createEmailJobQueue({
        connectionString: config.queueConnectionString ?? runtime.env.DATABASE_URL,
        emailClient: createEmailClient({
          apiKey: runtime.env.RESEND_API_KEY,
          from: runtime.env.EMAIL_FROM,
        }),
        logger: runtime.logger,
        onError: (error) => {
          runtime.logger.error('email job queue error', { error });

          reportUnexpectedError(error);
        },
        onJobFailed: (error, context) => {
          runtime.logger.error('email job failed', { error, ...context });

          if (context.retriesExhausted) {
            reportUnexpectedError(error);
          }
        },
      });

      scope.adopt(queue, async (started) => {
        stopping.abort();

        try {
          const stopped = await background.stop(JOB_QUEUE_STOP_TIMEOUT_MS);

          if (stopped.unfinished.length > 0) {
            runtime.logger.warn('stopping the email job queue with drains in flight', {
              unfinished: stopped.unfinished,
            });
          }
        } finally {
          await started.stop();
        }
      });

      await queue.start();

      runtime.logger.info('email job queue started');

      return { background, queue, stopSignal: stopping.signal };
    },
  });
}
