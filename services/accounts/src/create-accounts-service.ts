import { createService, reportUnexpectedError } from '@vers/service-runtime';
import type { Service } from '@vers/service-runtime';
import { openFile } from '@vers/sqlite';
import type { Engine, SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { systemClock } from '@zgeoff/std';
import * as jose from 'jose';
import { createAccountsRouter } from './create-accounts-router';
import type { AccountsRouter } from './create-accounts-router';
import { createEmailJobQueue } from './email/create-email-job-queue';
import type { EmailJobPayloads } from './email/create-email-job-queue';
import type { Mail } from './email/types';
import { envShape } from './env-shape';
import type { JobQueue } from './jobs/create-job-queue';
import { serviceCallers } from './services/constants';
import { createServiceCallHandler } from './services/create-service-call-handler';
import { createServicesRouter } from './services/create-services-router';
import type { ServicesRouter } from './services/create-services-router';
import { loadPlayerKeys } from './services/load-player-keys';
import type { ServiceCallSettings, ServiceRoutes } from './services/types';
import { exportSigningKeySet } from './session/export-signing-key-set';
import { accountsShape } from './tables';

interface CreateAccountsServiceConfig {
  readonly clock?: Clock;
  readonly createServiceRoutes: (
    router: AccountsRouter & ServicesRouter,
    callers: typeof serviceCallers,
  ) => ServiceRoutes;
  readonly mail: Mail;
  readonly openEngine: (path: string) => Engine;
}

interface AccountsResources {
  readonly file: SQLiteFile;
  readonly queue: JobQueue<EmailJobPayloads>;
  readonly router: AccountsRouter;
  readonly serviceCalls: ServiceCallSettings | null;
}

export async function createAccountsService(
  config: CreateAccountsServiceConfig,
): Promise<Service<typeof envShape, AccountsResources>> {
  const service = await createOriginalService(config);

  if (service.resources.serviceCalls !== null) {
    openServiceCalls(config, service, service.resources.serviceCalls);
  }

  return service;
}

// the program that copies the file stops the service 10 seconds after it was asked to
const EMAIL_STOP_LIMIT_MS = 8000;

function createOriginalService(
  config: CreateAccountsServiceConfig,
): Promise<Service<typeof envShape, AccountsResources>> {
  return createService({
    allowedIssuers: ['app-web'],
    createRouter: (_runtime, resources) => resources.router,
    envShape,
    name: 'service-accounts',
    onBoot: (resources) => {
      resources.queue.start();

      return Promise.resolve();
    },
    resources: async (runtime, scope) => {
      // first, because the last release can't read the file once this one has opened it
      const serviceCalls = await loadPlayerKeys(runtime.env);

      const opened = openFile(config.openEngine(runtime.env.FILE), accountsShape);

      if (opened.kind !== 'opened') {
        throw new Error(`file ${opened.kind}`);
      }

      const file = scope.adopt(opened.file, (adopted) => {
        adopted.close();
      });

      const queue = createEmailJobQueue({
        clock: config.clock ?? systemClock,
        emailClient: config.mail.createEmailClient({
          apiKey: runtime.env.RESEND_API_KEY,
          from: runtime.env.EMAIL_FROM,
        }),
        file,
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
        templates: config.mail,
      });

      scope.adopt(queue, async (adopted) => {
        const stopped = await adopted.stop(EMAIL_STOP_LIMIT_MS);

        if (stopped.unfinished.length > 0) {
          runtime.logger.warn('stopped with emails in flight', { unfinished: stopped.unfinished });
        }
      });

      // imported once at boot, not per request: every handler reuses this same resolved key
      const signingKey = await jose.importPKCS8(runtime.env.JWT_SIGNING_PRIVKEY, 'RS256', {
        extractable: true,
      });

      const retired =
        runtime.env.JWT_SIGNING_RETIRED_PUBKEY === undefined
          ? []
          : [await jose.importSPKI(runtime.env.JWT_SIGNING_RETIRED_PUBKEY, 'RS256')];

      const published = await exportSigningKeySet({ active: signingKey, retired });

      const router = createAccountsRouter({
        apiIdentifier: runtime.env.API_IDENTIFIER,
        clock: config.clock ?? systemClock,
        file,
        keyID: published.activeKeyID,
        queue,
        signingKey,
        signingKeySet: published.keySet,
      });

      return { file, queue, router, serviceCalls };
    },
  });
}

function openServiceCalls(
  config: CreateAccountsServiceConfig,
  service: Service<typeof envShape, AccountsResources>,
  settings: ServiceCallSettings,
): void {
  const clock = config.clock ?? systemClock;
  const resources = service.resources;

  const router = {
    ...resources.router,
    ...createServicesRouter({ clock, file: resources.file, keys: settings.keys }),
  };

  const handleServiceCall = createServiceCallHandler({
    clock,
    publicKeys: settings.publicKeys,
    routes: config.createServiceRoutes(router, serviceCallers),
    reportError: (error) => {
      service.logger.error('unexpected service error', { error });

      reportUnexpectedError(error);
    },
    reportRefusal: (path) => {
      service.logger.warn('service call refused', { path });
    },
  });

  service.app.post('/services/*', (context) => handleServiceCall(context.request), {
    parse: 'none',
  });
}
