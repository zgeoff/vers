import { accountsContract } from './accounts-contract';
import { servicesContract } from './services/services-contract';

export const contract = { ...accountsContract, services: servicesContract };
