import * as mail from '@vers/mail-resend';
import { createServiceRoutes } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import type { Clock } from '@zgeoff/std';
import { createAccountsService } from '../create-accounts-service';

interface CreateTestAccountsConfig {
  readonly clock?: Clock;
  readonly path?: string;
}

export async function createTestAccounts(config: CreateTestAccountsConfig = {}) {
  const engine = openBunEngine(config.path ?? ':memory:');

  const service = await createAccountsService({
    createServiceRoutes,
    mail,
    openEngine: () => engine,
    ...(config.clock !== undefined && { clock: config.clock }),
  });

  return {
    app: service.app,
    engine,
    file: service.resources.file,
    queue: service.resources.queue,
    stop: service.stop,
    [Symbol.asyncDispose]: service.stop,
  };
}
