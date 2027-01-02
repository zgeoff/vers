import { findActiveTrace } from '@vers/telemetry-otel/trace';
import { makeAccountsQACall } from './lib/qa-seed/make-accounts-qa-call';
import { SERVICE_URLS } from './lib/rpc/service-urls';
import { env } from './server/env';

export function startAccountsQACall() {
  return makeAccountsQACall({
    address: SERVICE_URLS.accounts,
    signingKey: env.SIGNING_KEY,
    readTrace: findActiveTrace,
  });
}
