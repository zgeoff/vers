import { makeForwardingMiddleware } from './forwarding/make-forwarder';

export function startForwarding(
  targets: Parameters<typeof makeForwardingMiddleware>[0],
  address: (request: Request) => string,
) {
  return makeForwardingMiddleware(targets, address, { now: Date.now }, fetch);
}
