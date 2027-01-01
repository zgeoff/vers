import type { RouterContract } from '@orpc/contract';
import type { ContractedRouter } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import type { HttpHandler, HttpResponseResolver } from 'msw';
import { http } from 'msw';
import type { ServicePrefix } from './rpc-prefix';
import { RPC_PREFIX } from './rpc-prefix';

export interface BuildMockServiceOptions<
  TContract extends RouterContract,
  TContext extends Record<string, unknown>,
> {
  baseUrl: string;

  contract: TContract;

  prefix?: ServicePrefix;

  resolveContext: (request: Request) => TContext | Promise<TContext>;

  router: ContractedRouter<TContract, TContext>;
}

export function buildMockService<
  TContract extends RouterContract,
  TContext extends Record<string, unknown>,
>(options: Readonly<BuildMockServiceOptions<TContract, TContext>>): Array<HttpHandler> {
  const prefix = options.prefix ?? RPC_PREFIX;

  return [http.all(`${options.baseUrl}${prefix}/*`, makeRPCResolver(options, prefix))];
}

function makeRPCResolver<
  TContract extends RouterContract,
  TContext extends Record<string, unknown>,
>(
  options: Readonly<BuildMockServiceOptions<TContract, TContext>>,
  prefix: ServicePrefix,
): HttpResponseResolver {
  const rpcHandler = new RPCHandler<TContext>(options.router, { errorStatuses: ERROR_STATUS_MAP });

  return async (info) => {
    const context = await options.resolveContext(info.request);

    const handled = await rpcHandler.handle(info.request, {
      context,
      prefix,
    });

    return handled.matched ? handled.response : new Response(null, { status: 404 });
  };
}
