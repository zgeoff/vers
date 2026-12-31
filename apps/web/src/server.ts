import { fileURLToPath } from 'node:url';
import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';
import { startMetricsExport, startTraceExport } from '@vers/service-utils/otel';
import { staticMiddleware } from 'srvx/static';
import { makeAccountCalls } from './account-calls/make-account-calls';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from './lib/auth/read-auth-session-config';
import { playerAccountsClient } from './lib/rpc/clients/player-accounts-client';
import { makePlayPage } from './play/make-play-page';
import { env } from './server/env';
import { getClientIPAddress } from './server/get-client-ip-address';
import { logger } from './server/logger';
import { makeRateLimiter } from './server/make-rate-limiter';
import { makeRequestLogger } from './server/make-request-logger';
import { makeSecureHeaders } from './server/make-secure-headers';
import { makeUmamiProxy } from './server/make-umami-proxy';
import { withMiddleware } from './server/middleware';
import { RATE_LIMIT_MAX_MULTIPLE } from './server/rate-limit-max-multiple';
import { readRequestSession } from './server/read-request-session';
import { recoverFailedRequest } from './server/recover-failed-request';
import { redirectToHTTPS } from './server/redirect-to-https';
import { rejectNonHTMLAccept } from './server/reject-non-html-accept';
import { removeTrailingSlash } from './server/remove-trailing-slash';
import { startSentryNode } from './server/start-sentry-node';
import { withRequestTrace } from './server/with-request-trace';
import { startForwarding } from './start-forwarding';

// static imports, never a top-level `await import()`: rolldown can fold a chunk into this entry that
// imports it back, and Node exits 13 on the unsettled cycle.
if (env.isProduction && env.SENTRY_DSN !== undefined) {
  startSentryNode(env.SENTRY_DSN);
}

if (env.OTEL_EXPORTER_OTLP_ENDPOINT !== undefined) {
  startTraceExport({ serviceName: 'app-web' });
  startMetricsExport({ serviceName: 'app-web' });
}

// the browser posts error envelopes to the host of the DSN baked into the client bundle, so the
// CSP allows that origin — the same variable must be present at build and at runtime
const SENTRY_ORIGIN =
  env.VITE_SENTRY_DSN === undefined ? null : new URL(env.VITE_SENTRY_DSN).origin;

const authSessionConfig = readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS);

const accountCalls =
  playerAccountsClient === null
    ? []
    : [
        makeAccountCalls({
          accounts: playerAccountsClient,
          address: env.PUBLIC_URL,
          readCookieToken: async (request) => {
            const session = await readRequestSession(request, authSessionConfig);

            return session.refreshToken;
          },
        }),
      ];

const serverEntry = {
  fetch: withMiddleware(
    [
      // outermost so a rejection from any later step still becomes a response
      recoverFailedRequest,

      // ahead of the request logger so its lines already run inside the trace scope
      withRequestTrace,
      makeRequestLogger(logger),
      removeTrailingSlash,
      redirectToHTTPS,

      // ahead of the secure headers, because the game's page has a policy of its own
      makePlayPage({
        serveFile: servePageFiles,
        sentryOrigin: SENTRY_ORIGIN,
        savedCopy: env.PLAY_SAVED_COPY,
      }),
      makeSecureHeaders({ sentryOrigin: SENTRY_ORIGIN }),
      makeRateLimiter({ maxMultiple: RATE_LIMIT_MAX_MULTIPLE }),
      ...accountCalls,
      startForwarding({ game: env.GAME_URL, features: env.FEATURES_URL }, getClientIPAddress),
      makeUmamiProxy({ upstream: env.UMAMI_URL ?? null }),
      serveClientAssets,

      // last, so only a request bound for a route reaches it
      rejectNonHTMLAccept,
    ],
    createStartHandler(defaultStreamHandler),
  ),
};

export default serverEntry;

// resolved from this built file's own location (`dist/server/server.js`) rather than the
// process's cwd, since the root `server.mjs` shim and the Docker runtime image invoke this bundle
// from different working directories
const PAGE_DIRECTORY = fileURLToPath(new URL('../page', import.meta.url));
const pageFiles = staticMiddleware({ dir: PAGE_DIRECTORY });

function servePageFiles(request: Request, next: () => Promise<Response>): Promise<Response> {
  // srvx permits a synchronous `Response`; wrapping normalizes its return to this file's own
  // `Middleware` return type.
  return Promise.resolve(pageFiles(request, next));
}

const CLIENT_ASSETS_DIRECTORY = fileURLToPath(new URL('../client', import.meta.url));
const clientAssets = staticMiddleware({ dir: CLIENT_ASSETS_DIRECTORY });

function serveClientAssets(request: Request, next: () => Promise<Response>): Promise<Response> {
  return Promise.resolve(clientAssets(request, next));
}
