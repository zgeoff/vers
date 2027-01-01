import { productEventSchema } from '@vers/product-events';
import { parseJSONObject } from '../account-calls/parse-json-object';
import { readBoundedBody } from '../account-calls/read-bounded-body';
import { runProductEventIngest } from '../lib/product-events/run-product-event-ingest';

const MAX_BYTES = 4 * 1024;

// Takes one event from the game's page, for whoever the site has signed in.
export async function answerProductEvent(request: Request, address: string): Promise<Response> {
  // a browser adds the cookie to another site's request by itself, with that site's origin
  if (request.headers.get('origin') !== new URL(address).origin) {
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

  await runProductEventIngest(event.data);

  return buildAnswer(204);
}

function buildAnswer(status: number): Response {
  return new Response(null, { status, headers: { 'cache-control': 'no-store' } });
}
