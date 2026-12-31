import * as mail from '@vers/mail-resend';
import { createServiceRoutes } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAccountsService } from './create-accounts-service';

const service = await createAccountsService({
  createServiceRoutes,
  mail,
  openEngine: openBunEngine,
});

service.serve();
