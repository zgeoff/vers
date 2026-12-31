import { openBunEngine } from '@vers/sqlite-bun';
import { createAccountsService } from './create-accounts-service';

const service = await createAccountsService({ openEngine: openBunEngine });

service.serve();
