import type { RPCLink } from '@orpc/client/fetch';
import { buildRPCLink } from '@vers/contract-base';
import type { ServiceName } from '@vers/service-auth';
import { sendLinkRequest } from '@vers/service-utils/orpc';
import { buildTraceparent, createTraceContext } from '@vers/trace';
import type { ServiceLinkContext } from './types';

export function buildProxyServiceLink(service: ServiceName): RPCLink<ServiceLinkContext> {
  return buildRPCLink<ServiceLinkContext>({
    fetch: sendLinkRequest,
    headers: () => ({ traceparent: buildTraceparent(createTraceContext()) }),
    origin: globalThis.location.origin,
    url: `/api/rpc/${service}`,
  });
}
