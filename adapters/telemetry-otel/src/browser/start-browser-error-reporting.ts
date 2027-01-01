import * as Sentry from '@sentry/browser';

interface StartBrowserErrorReportingOptions {
  readonly environment: string;

  // whether to drop the event of this error
  readonly isExpected: (error: unknown) => boolean;

  // test-only: the SDK's default integrations patch the console, fetch and history, and send a
  // session envelope, and an event dropped by a processor queues a client report that goes out
  // later, so both would leak into a shared test run
  readonly disableDefaultIntegrations?: boolean;
}

export function startBrowserErrorReporting(
  dsn: string,
  options: Readonly<StartBrowserErrorReportingOptions>,
): void {
  Sentry.init({
    dsn,
    environment: options.environment,

    // on, the SDK gives an event from a non-Error value a synthetic stack of the capture site, which
    // splits its issue group in the error backend
    attachStacktrace: false,

    // the user's identity goes on each event, and every other category keeps the SDK's default
    dataCollection: { userInfo: true },

    // tracing lives on the OpenTelemetry path; the error backend drops transaction envelopes
    tracesSampleRate: 0,

    beforeSend: (event, hint) => (options.isExpected(hint.originalException) ? null : event),
    ...(options.disableDefaultIntegrations === true && {
      defaultIntegrations: false,
      sendClientReports: false,
    }),
  });
}
