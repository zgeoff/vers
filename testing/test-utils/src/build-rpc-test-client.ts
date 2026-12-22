import { createORPCClient } from '@orpc/client';
import type { RouterContract, RouterContractClient } from '@orpc/contract';
import { buildRPCLink } from '@vers/contract-base';

interface RPCTestClientApp {
  readonly handle: (request: Request) => Promise<Response> | Response;
}

interface BuildRPCTestClientOptions {
  readonly headers?: Readonly<Record<string, string>>;

  readonly token?: string;

  readonly url?: string;
}

export function buildRPCTestClient<TContract extends RouterContract>(
  app: RPCTestClientApp,
  options?: BuildRPCTestClientOptions,
): RouterContractClient<TContract> {
  const headers = {
    ...(options?.token !== undefined && { authorization: `Bearer ${options.token}` }),
    ...options?.headers,
  };

  const target = new URL(options?.url ?? 'http://test.local/rpc');

  const link = buildRPCLink({
    fetch: (url, init) => Promise.resolve(app.handle(new Request(url, init))),
    ...(Object.keys(headers).length > 0 && { headers }),
    origin: target.origin,
    url: `/${target.pathname.slice(1)}`,
  });

  return createORPCClient(link);
}
