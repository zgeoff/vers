import { reportBrowserError } from '@vers/telemetry-otel/browser';
import { buildQueryClient } from './lib/query/build-query-client';
import { subscribeToQueryBroadcast } from './lib/query/subscribe-to-query-broadcast';
import { orpc } from './lib/rpc/orpc';
import type { RouterAppContext } from './routes/__root';

export function startRouterContext(): RouterAppContext {
  const queryClient = buildQueryClient(reportBrowserError);

  // the browser session owns the cross-tab mirror: one subscription lives as long as the client it
  // carries, and the SSR call this shares a factory with subscribes to nothing
  subscribeToQueryBroadcast(queryClient, reportBrowserError);

  return { orpc, queryClient, reportFault: reportBrowserError };
}
