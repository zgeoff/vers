import { signServiceToken } from '@vers/caller';
import type { TraceContext } from '@vers/trace';
import { buildTraceparent } from '@vers/trace';
import { systemClock } from '@zgeoff/std';
import { recordServiceCallFailure } from '../metrics/record-service-call-failure';
import { serviceDispatcher } from '../rpc/service-dispatcher';
import type { ServiceFetchInit } from '../rpc/types';

interface AccountsQACallOptions {
  readonly address: string;
  readonly signingKey: string;
  readonly readTrace: () => TraceContext | undefined;
}

const LIMIT_MS = 5000;

// Passes a QA call on to the accounts service under a token of the web app's own, and answers with
// the service's reply.
export function makeAccountsQACall(options: Readonly<AccountsQACallOptions>) {
  return async (request: Request, procedure: string): Promise<Response> => {
    const body = await request.text();

    const token = await signServiceToken({
      from: 'web',
      to: 'accounts',
      privateKey: options.signingKey,
      nowMs: systemClock.now(),
    });

    const trace = options.readTrace();

    const init: ServiceFetchInit = {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        ...(trace !== undefined && { traceparent: buildTraceparent(trace) }),
      },
      body,
      dispatcher: serviceDispatcher,

      // the body can hold a password, and a followed redirect would send it to another address
      redirect: 'error',
      signal: AbortSignal.timeout(LIMIT_MS),
    };

    try {
      const reply = await fetch(new URL(`/services/${procedure}`, options.address), init);
      const text = await reply.text();

      return new Response(text, {
        status: reply.status,
        headers: { 'content-type': reply.headers.get('content-type') ?? 'application/json' },
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      const reason = isTimeout ? 'timeout' : 'transport';

      recordServiceCallFailure(reason);

      return new Response(null, { status: 503 });
    }
  };
}
