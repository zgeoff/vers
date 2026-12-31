import * as mail from '@vers/email';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAccountsService } from './create-accounts-service';

const service = await createAccountsService({ mail, openEngine: openBunEngine });

service.serve();
