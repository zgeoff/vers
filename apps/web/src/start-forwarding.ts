import { findActiveTrace } from '@vers/telemetry-otel/trace';
import { makeForwardingMiddleware } from './forwarding/make-forwarder';

export function startForwarding(
  targets: Parameters<typeof makeForwardingMiddleware>[0],
  address: (request: Request) => string,
) {
  return makeForwardingMiddleware(targets, address, {
    clock: { now: Date.now },
    readTrace: () => findActiveTrace() ?? null,
    send: fetch,
  });
}
