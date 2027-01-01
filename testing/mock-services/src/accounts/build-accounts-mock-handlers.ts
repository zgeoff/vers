import { accountsContract } from '@vers/accounts-contract';
import { buildMockService } from '@vers/client-test-utils/orpc';
import type { HttpHandler } from 'msw';
import { resolveSessionContext } from '../resolve-session-context';
import { accountsRouter } from './accounts-router';

export function buildAccountsMockHandlers(baseUrl: string): Array<HttpHandler> {
  return buildMockService({
    baseUrl,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
    router: accountsRouter,
  });
}
