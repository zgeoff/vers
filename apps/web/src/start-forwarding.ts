import { makeForwardingMiddleware } from './forwarding/make-forwarder';
import { env } from './server/env';
import { getClientIPAddress } from './server/get-client-ip-address';

export function startForwarding() {
  return makeForwardingMiddleware(
    { game: env.GAME_URL, accounts: env.ACCOUNTS_URL, features: env.FEATURES_URL },
    getClientIPAddress,
    { now: Date.now },
    fetch,
  );
}
