import { createAccountsService } from './create-accounts-service';

const service = await createAccountsService();

service.serve();
