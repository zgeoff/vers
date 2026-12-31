import crypto from 'node:crypto';
import { buildCSPHeaderValue } from './build-csp-header-value';
import { CSP_NONCE_HEADER } from './csp-nonce-header';
import { FIXED_SECURE_HEADERS } from './fixed-secure-headers';
import type { Middleware } from './middleware';

interface MakeSecureHeadersOptions {
  readonly sentryOrigin: string | null;
}

export function makeSecureHeaders(options: MakeSecureHeadersOptions): Middleware {
  return async (request, next) => {
    const nonce = crypto.randomBytes(16).toString('hex');

    request.headers.set(CSP_NONCE_HEADER, nonce);

    const response = await next();

    const contentType = response.headers.get('content-type');

    if (contentType === null || !contentType.includes('text/html')) {
      return response;
    }

    const headers = new Headers(response.headers);

    headers.set(
      'Content-Security-Policy',
      buildCSPHeaderValue({ nonce, sentryOrigin: options.sentryOrigin }),
    );

    for (const [name, value] of FIXED_SECURE_HEADERS) {
      headers.set(name, value);
    }

    return new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    });
  };
}
