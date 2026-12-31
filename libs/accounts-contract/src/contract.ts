import { accountsContract } from './accounts-contract';
import { qaContract } from './qa/qa-contract';
import { servicesContract } from './services/services-contract';

export const contract = { ...accountsContract, qa: qaContract, services: servicesContract };
