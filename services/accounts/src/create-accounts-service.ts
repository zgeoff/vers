import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { createEmailClient } from '@vers/email';
import { JOB_QUEUE_STOP_TIMEOUT_MS } from '@vers/jobs';
import type { JobQueue } from '@vers/jobs';
import { createService, reportUnexpectedError } from '@vers/service-runtime';
import type { Service } from '@vers/service-runtime';
import type { BackgroundWork } from '@zgeoff/std';
import { createBackgroundWork } from '@zgeoff/std';
import * as jose from 'jose';
import type { Kysely } from 'kysely';
import { createAccountsRouter } from './create-accounts-router';
import { createEmailJobQueue } from './email/create-email-job-queue';
import type { EmailJobPayloads } from './email/create-email-job-queue';
import { envShape } from './env-shape';
import { exportSigningKeySet } from './session/export-signing-key-set';

interface CreateAccountsServiceConfig {
  readonly db?: Kysely<DB>;
  readonly emailQueue?: JobQueue<EmailJobPayloads>;
  readonly queueConnectionString?: string;
}

interface AccountsResources {
  readonly background: BackgroundWork;
  readonly db: Kysely<DB>;
  readonly queue: JobQueue<EmailJobPayloads>;
  readonly stopSignal: AbortSignal;
}

export function createAccountsService(
  config: CreateAccountsServiceConfig = {},
): Promise<Service<typeof envShape, AccountsResources>> {
  return createService({
    allowedIssuers: ['app-web'],
    createRouter: async (runtime, resources) => {
      // imported once at boot, not per request: every handler reuses this same resolved key
      const signingKey = await jose.importPKCS8(runtime.env.JWT_SIGNING_PRIVKEY, 'RS256', {
        extractable: true,
      });

      const retired =
        runtime.env.JWT_SIGNING_RETIRED_PUBKEY === undefined
          ? []
          : [await jose.importSPKI(runtime.env.JWT_SIGNING_RETIRED_PUBKEY, 'RS256')];

      const published = await exportSigningKeySet({ active: signingKey, retired });

      return createAccountsRouter({
        apiIdentifier: runtime.env.API_IDENTIFIER,
        background: resources.background,
        db: resources.db,
        keyID: published.activeKeyID,
        logger: runtime.logger,
        queue: resources.queue,
        signingKey,
        signingKeySet: published.keySet,
        stopSignal: resources.stopSignal,
      });
    },
    envShape,
    name: 'service-accounts',
    onBoot: (resources) => resources.queue.drain(),
    resources: async (runtime, scope) => {
      const db =
        config.db ??
        scope.adopt(createDB({ databaseURL: runtime.env.DATABASE_URL }), (opened) =>
          opened.destroy(),
        );

      const stopping = new AbortController();

      const background = createBackgroundWork({
        onError: (error, label) => {
          runtime.logger.error('email background work failed', { error, label });

          reportUnexpectedError(error);
        },
      });

      const queue =
        config.emailQueue ??
        createEmailJobQueue({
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

      return { background, db, queue, stopSignal: stopping.signal };
    },
  });
}
