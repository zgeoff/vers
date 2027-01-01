import { getLogger } from '@logtape/logtape';
import { openLink } from '@vers/caller';
import * as mail from '@vers/mail-resend';
import { createServiceRoutes, startListener } from '@vers/service-http';
import type { AccountsSettings, Boot, Listening } from '@vers/service-http';
import type { SQLiteFile } from '@vers/sqlite';
import { withRootSpan } from '@vers/telemetry-otel/trace';
import { systemClock } from '@zgeoff/std';
import { createAccountsRouter } from './create-accounts-router';
import { createEmailJobQueue } from './email/create-email-job-queue';
import { serviceCallers } from './services/constants';
import { createServicesRouter } from './services/create-services-router';
import type { PlayerKeys } from './services/types';
import type { UserKeys } from './session/types';

interface AccountsParts {
  readonly settings: AccountsSettings;
  readonly file: SQLiteFile;
  readonly playerKeys: PlayerKeys;
  readonly userKeys: UserKeys;
}

// the program that copies the file stops the service 10 seconds after it was asked to
const EMAIL_STOP_LIMIT_MS = 8000;

export function startAccounts(boot: Boot, parts: AccountsParts): Promise<Listening> {
  const settings = parts.settings;
  const file = parts.file;
  const clock = { ...systemClock, ...boot.clock };
  const logger = getLogger(['vers', 'accounts']);

  const queue = createEmailJobQueue({
    clock,
    emailClient: mail.createEmailClient({
      apiKey: settings.RESEND_API_KEY,
      from: settings.EMAIL_FROM,
    }),
    file,
    logger,
    onError: (error) => {
      logger.error('email job queue error', { error });
      boot.reportError?.(error);
    },
    onJobFailed: (error, context) => {
      logger.error('email job failed', { error, ...context });

      if (context.retriesExhausted) {
        boot.reportError?.(error);
      }
    },
    runInTrace: withRootSpan,
    templates: mail,
  });

  const router = {
    ...createAccountsRouter({
      apiIdentifier: settings.API_IDENTIFIER,
      clock,
      file,
      keyID: parts.userKeys.activeKeyID,
      queue,
      signingKey: parts.userKeys.signingKey,
      signingKeySet: parts.userKeys.keySet,
    }),
    ...createServicesRouter({ clock, file, keys: parts.playerKeys }),
  };

  const stopQueue = async () => {
    const stopped = await queue.stop(EMAIL_STOP_LIMIT_MS);

    if (stopped.unfinished.length > 0) {
      logger.warn('stopped with emails in flight', { unfinished: stopped.unfinished });
    }
  };

  return startListener(
    boot,
    (link) =>
      openLink(
        {
          open: async (calls: typeof router) => {
            const listener = await link.open(createServiceRoutes(calls, serviceCallers));

            queue.start();

            return {
              // together, because a slow request would use up the time that the emails have
              stop: async () => {
                const emails = stopQueue();

                try {
                  await listener.stop();
                } finally {
                  await emails;
                }
              },
            };
          },
        },
        router,
        file,
      ),
    file,
  );
}
