import { productEventSchema } from '@vers/product-events';
import { findBearerToken } from '../account-calls/find-bearer-token';
import { parseJSONObject } from '../account-calls/parse-json-object';
import { readBoundedBody } from '../account-calls/read-bounded-body';
import { runProductEventIngest } from '../lib/product-events/run-product-event-ingest';
import { loadAppActor } from '../lib/rpc/load-app-actor';
import type { PlayerAccounts } from '../types';

interface ProductEventConfig {
  // the site's own address, which a browser sends as the origin of each of its pages' calls
  readonly address: string;
  readonly accounts: PlayerAccounts;
}

const MAX_BYTES = 4 * 1024;

// Takes one event from the game's page, for whoever the site has signed in, or from the desktop app,
// for whoever the app is signed in as.
export async function answerProductEvent(
  request: Request,
  config: ProductEventConfig,
): Promise<Response> {
  // a browser adds the cookie to another site's request by itself, and can't add this header
  const appToken = request.headers.has('cookie') ? undefined : findBearerToken(request);

  if (appToken === undefined && request.headers.get('origin') !== new URL(config.address).origin) {
    return buildAnswer(403);
  }

  const body = await readBoundedBody(request, MAX_BYTES);

  if (body === null) {
    return buildAnswer(413);
  }

  const event = productEventSchema.safeParse(parseJSONObject(body));

  if (!event.success) {
    return buildAnswer(400);
  }

  await (appToken === undefined
    ? runProductEventIngest(event.data)
    : runProductEventIngest(event.data, () => loadAppActor(config.accounts, appToken)));

  return buildAnswer(204);
}

function buildAnswer(status: number): Response {
  return new Response(null, { status, headers: { 'cache-control': 'no-store' } });
}
