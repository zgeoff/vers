import { FIXED_SECURE_HEADERS } from '../server/fixed-secure-headers';
import type { Middleware } from '../server/middleware';

interface PlayPageOptions {
  // answers with the built file at the request's own path, or calls next
  readonly serveFile: Middleware;
  readonly sentryOrigin: string | null;
}

// Gives the game's one static page for each address under /play, and the files that it loads.
export function makePlayPage(options: PlayPageOptions): Middleware {
  const pageHeaders = buildHeaders({
    policy: buildPolicy("'self'", options.sentryOrigin),
    cacheControl: 'no-cache',
  });

  // A worker takes its policy from its own response. The device's worker also runs WebAssembly, and
  // imports from a blob each rules file whose hash it has checked.
  const fileHeaders = buildHeaders({
    policy: buildPolicy("'self' 'wasm-unsafe-eval' blob:", options.sentryOrigin),
    cacheControl: 'public, max-age=31536000, immutable',
  });

  return async (request, next) => {
    const url = new URL(request.url);

    if (url.pathname !== '/play' && !url.pathname.startsWith('/play/')) {
      return next();
    }

    if (url.pathname.startsWith('/play/assets/')) {
      const file = await options.serveFile(request, answerNotFound);

      return file.ok ? withHeaders(file, fileHeaders) : file;
    }

    const pageRequest = new Request(new URL('/play/play.html', url), {
      method: request.method,
      headers: request.headers,
    });

    const page = await options.serveFile(pageRequest, answerNotFound);

    return withHeaders(page, pageHeaders);
  };
}

type HeaderList = ReadonlyArray<readonly [string, string]>;

interface HeaderChoices {
  readonly policy: string;
  readonly cacheControl: string;
}

function buildHeaders(choices: HeaderChoices): HeaderList {
  return [
    ...FIXED_SECURE_HEADERS,
    ['Content-Security-Policy', choices.policy],
    ['Cache-Control', choices.cacheControl],
  ];
}

function buildPolicy(scripts: string, sentryOrigin: string | null): string {
  const connect = sentryOrigin === null ? "'self'" : `'self' ${sentryOrigin}`;

  return [
    "default-src 'none'",
    `script-src ${scripts}`,
    "worker-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    `connect-src ${connect}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
  ].join('; ');
}

function answerNotFound(): Promise<Response> {
  return Promise.resolve(new Response(null, { status: 404 }));
}

function withHeaders(response: Response, added: HeaderList): Response {
  const headers = new Headers(response.headers);

  for (const [name, value] of added) {
    headers.set(name, value);
  }

  return new Response(response.body, { headers, status: response.status });
}
