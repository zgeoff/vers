import { createORPCClient } from '@orpc/client';
import { activityContract } from '@vers/contract-activity';
import { buildRPCLink } from '@vers/contract-base';
import {
  SESSION_SUPERSEDED_HEADER,
  makeIsRetryable,
  makeRetryInterceptor,
} from '@vers/service-utils/orpc';
import type { ActivityCallContext, ActivityServiceClient } from './types';

interface CreateActivityServiceClientHooks {
  readonly onExchangeFailed: (detail: string) => void;
  readonly onSessionSuperseded: () => void;
}

export function createActivityServiceClient(
  hooks: Readonly<CreateActivityServiceClientHooks>,
): ActivityServiceClient {
  const sendRequest = async (url: string, init: RequestInit): Promise<Response> => {
    const procedure = new URL(url).pathname.split('/').at(-1) ?? '';
    let response: Response;

    try {
      response = await fetch(url, init);
    } catch (error) {
      hooks.onExchangeFailed(
        `${procedure} unanswered ${error instanceof Error ? error.name : 'unknown'}`,
      );

      throw error;
    }

    if (!response.ok) {
      hooks.onExchangeFailed(`${procedure} answered ${response.status}`);
    }

    // reported, never awaited: the discard queues behind the flow in flight, and that flow may be
    // the one awaiting this very response
    if (response.headers.has(SESSION_SUPERSEDED_HEADER)) {
      hooks.onSessionSuperseded();
    }

    return response;
  };

  const link = buildRPCLink<ActivityCallContext>({
    transportInterceptors: [
      makeRetryInterceptor({ isRetryable: makeIsRetryable(activityContract) }),
    ],

    fetch: sendRequest,

    // a call made with no options at all reaches this callback with an undefined context
    headers: (options) =>
      options.context?.traceparent === undefined
        ? {}
        : { traceparent: options.context.traceparent },
    origin: globalThis.location.origin,
    url: '/api/rpc/activity',
  });

  return createORPCClient(link);
}
