import { match } from 'ts-pattern';
import type { CaptureEvent } from './types';

export function formatCaptureEvent(event: CaptureEvent): string {
  return match(event)
    .with({ kind: 'attached' }, (attached) => `attached worker ${attached.targetID}`)
    .with(
      { kind: 'body' },
      (received) => `   response ${received.url}: ${toShownBody(received.url, received.body)}`,
    )
    .with({ kind: 'detached' }, (detached) => `worker ${detached.targetID} closed`)
    .with({ kind: 'failure' }, (failure) => `!! failed ${failure.url}: ${failure.reason}`)
    .with(
      { kind: 'request' },
      (request) =>
        `>> ${request.method} ${request.url}\n   body: ${toShownBody(request.url, request.body)}`,
    )
    .with({ kind: 'response' }, (response) => `<< ${response.status} ${response.url}`)
    .exhaustive();
}

const BODY_LIMIT = 1500;

function toShownBody(url: string, body: string): string {
  // a player's token or signed yes is in these, and a capture gets pasted into an issue
  if (url.includes('/api/accounts/')) {
    return '(hidden)';
  }

  return body.length > BODY_LIMIT ? `${body.slice(0, BODY_LIMIT)}…` : body;
}
