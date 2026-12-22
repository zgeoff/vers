import type { ClientContext, StandardLazyResponse } from '@orpc/client';
import { MalformedResponseError } from '@orpc/client';
import type { StandardLinkTransportInterceptor } from '@orpc/client/standard';

// the link decodes every status under 400 as a success, and any body it can't read as the output
export function makeAnswerCheckInterceptor<
  T extends ClientContext,
>(): StandardLinkTransportInterceptor<T> {
  return async (call) => {
    const response = await call.next();

    return requireRPCAnswer(response);
  };
}

function requireRPCAnswer(response: StandardLazyResponse): StandardLazyResponse {
  if (response.status >= 300 && response.status < 400) {
    throw new Error(`unexpected redirect response with status ${response.status}`);
  }

  // a browser answers an unfollowed redirect with status 0
  if (response.status < 200) {
    throw new MalformedResponseError({
      response: { body: undefined, headers: response.headers, status: response.status },
    });
  }

  const contentType = response.headers['content-type'];

  if (response.status < 300 && contentType !== undefined && !isJSONContentType(contentType)) {
    throw new Error(`unexpected content type ${String(contentType)} in a successful response`);
  }

  return response;
}

function isJSONContentType(contentType: ReadonlyArray<string> | string): boolean {
  const [mediaType = ''] = String(contentType).split(';');

  return mediaType.trim().toLowerCase() === 'application/json';
}
