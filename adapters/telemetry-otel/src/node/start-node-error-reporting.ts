import * as Sentry from '@sentry/node';
import type { NodeOptions } from '@sentry/node';
import { sentryHandle } from '../sentry-handle';

interface StartNodeErrorReportingOptions {
  readonly environment: string;
  readonly beforeSend?: NodeOptions['beforeSend'];

  // test-only: the SDK's default integrations install global uncaughtException and
  // unhandledRejection handlers plus session auto-tracking, which would leak into a shared test run
  readonly disableDefaultIntegrations?: boolean;
}

// for a server that runs on Node, whose entry can't wait for an import
//
// no `@sentry/profiling-node`: its native per-platform bindings cannot be bundled by the SSR build
export function startNodeErrorReporting(
  dsn: string,
  options: Readonly<StartNodeErrorReportingOptions>,
): void {
  sentryHandle.current = Sentry;

  Sentry.init({
    dsn,
    environment: options.environment,

    // on, the SDK gives a captured message a synthetic stack of the capture site, which splits its
    // issue group in the error backend
    attachStacktrace: false,

    // tracing lives on the OpenTelemetry path: with no `tracesSampleRate` the SDK opens no spans of
    // its own, and the OpenTelemetry integration puts the active span's trace on each event
    integrations: [Sentry.httpIntegration(), Sentry.openTelemetryIntegration()],

    // the SDK collects cookies and every HTTP body type by default, and its name filter misses some
    // of the session cookies, while a login or sign-up body carries the password
    dataCollection: { cookies: false, httpBodies: [], userInfo: true },

    // the error backend discards client reports
    sendClientReports: false,
    ...(options.beforeSend !== undefined && { beforeSend: options.beforeSend }),
    ...(options.disableDefaultIntegrations === true && { defaultIntegrations: false }),
  });
}
