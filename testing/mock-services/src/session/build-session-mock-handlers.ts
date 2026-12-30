import { sessionContract } from '@vers/accounts-contract';
import { buildMockService } from '@vers/client-test-utils/orpc';
import type { HttpHandler } from 'msw';
import { resolveSessionContext } from '../resolve-session-context';
import { sessionRouter } from './session-router';

export function buildSessionMockHandlers(baseUrl: string): Array<HttpHandler> {
  return buildMockService({
    baseUrl,
    contract: sessionContract,
    resolveContext: resolveSessionContext,
    router: sessionRouter,
  });
}
