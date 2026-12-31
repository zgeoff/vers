import { Agent } from 'undici';

// undici keeps an idle socket for 4s by default, so a longer life saves later calls a connect
export const serviceDispatcher = new Agent({ keepAliveTimeout: 30_000 });
