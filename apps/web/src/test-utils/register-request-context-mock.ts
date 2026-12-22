import { afterEach, mock } from 'bun:test';
import * as reactStartServer from '@tanstack/react-start/server';
import type { RequestContextState, StubCookieOptions } from './request-context-holder';
import { requestContextHolder } from './request-context-holder';

export async function registerRequestContextMock(): Promise<void> {
  afterEach(() => {
    requestContextHolder.current = null;
  });

  await mock.module('@tanstack/react-start/server', () => ({
    ...reactStartServer,

    deleteCookie(name: string, options?: StubCookieOptions): void {
      requireContext().responseCookies.set(name, { options: { ...options, maxAge: 0 }, value: '' });
    },

    // mirrors Start, which reads a cookie from the request header alone and never sees one that
    // the same request set
    getCookie(name: string): string | undefined {
      return requireContext().requestCookies.get(name);
    },

    getRequest(): Request {
      return requireContext().request;
    },

    getRequestHeader(name: string): string | undefined {
      return requireContext().headers.get(name) ?? undefined;
    },

    getRequestHeaders(): Headers {
      return requireContext().headers;
    },

    getRequestIP(): string | undefined {
      return requireContext().ip;
    },

    getRequestUrl(): URL {
      return requireContext().url;
    },

    setCookie(name: string, value: string, options?: StubCookieOptions): void {
      requireContext().responseCookies.set(name, { options, value });
    },
  }));
}

function requireContext(): RequestContextState {
  const current = requestContextHolder.current;

  if (current === null) {
    throw new Error('ambient request context read outside a withRequestContext block');
  }

  return current;
}
