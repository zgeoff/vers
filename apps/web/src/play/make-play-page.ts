import { match } from 'ts-pattern';
import { FIXED_SECURE_HEADERS } from '../server/fixed-secure-headers';
import type { Middleware } from '../server/middleware';
import { buildSceneCookie } from './build-scene-cookie';

interface PlayPageOptions {
  // answers with the built file at the request's own path, or calls next
  readonly serveFile: Middleware;
  readonly sentryOrigin: string | null;

  // off takes the saved copy of the game off each browser at its next visit
  readonly savedCopy: 'off' | 'on';

  // off leaves the 3D scene out of the game
  readonly readScene: () => Promise<'off' | 'on'>;
}

type HeaderList = ReadonlyArray<readonly [string, string]>;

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

  // it lies outside the page's own path, and covers that path whole
  const serviceWorkerHeaders: HeaderList = [
    ...buildHeaders({
      policy: buildPolicy("'self'", options.sentryOrigin),
      cacheControl: 'no-cache',
    }),
    ['Service-Worker-Allowed', '/play'],
  ];

  const serviceWorkerPath = match(options.savedCopy)
    .with('on', () => '/play/service-worker.js')
    .with('off', () => '/play/service-worker-removal.js')
    .exhaustive();

  const serve = (request: Request, path: string) =>
    options.serveFile(
      new Request(new URL(path, request.url), {
        method: request.method,
        headers: request.headers,
      }),
      answerNotFound,
    );

  return async (request, next) => {
    const url = new URL(request.url);

    if (url.pathname !== '/play' && !url.pathname.startsWith('/play/')) {
      return next();
    }

    if (url.pathname.startsWith('/play/assets/')) {
      const file = await options.serveFile(request, answerNotFound);

      return file.ok ? withHeaders(file, fileHeaders) : file;
    }

    if (url.pathname === '/play/service-worker.js') {
      const worker = await serve(request, serviceWorkerPath);

      return withHeaders(worker, serviceWorkerHeaders);
    }

    const page = await serve(request, '/play/play.html');
    const scene = await options.readScene();

    const cookie = buildSceneCookie(scene, request.headers.get('cookie') ?? '');
    const cookieHeaders: HeaderList = cookie === null ? [] : [['Set-Cookie', cookie]];

    return withHeaders(page, [...pageHeaders, ...cookieHeaders]);
  };
}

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
