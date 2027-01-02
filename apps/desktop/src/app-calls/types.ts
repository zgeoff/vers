import type { ContractRouterClient } from '@orpc/contract';
import type { appContract } from './app-contract';

export type AppClient = ContractRouterClient<typeof appContract>;

// either end of the lines between the page and the program
export type AppPort = Pick<MessagePort, 'addEventListener' | 'postMessage'>;

// how the program reaches the site
export interface SiteRoute {
  // the site's own address, such as https://versidle.com
  readonly site: string;
  readonly send: (request: Request) => Promise<Response>;
}
