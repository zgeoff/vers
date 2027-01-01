import { reportBrowserError, startBrowserErrorReporting } from '@vers/telemetry-otel/browser';
import { isViewTransitionAbort } from './lib/is-view-transition-abort';

// Starts the error reports, and answers with the way to report a fault that something else caught.
export function startSentryReact(): (cause: unknown) => void {
  const dsn: string | undefined = import.meta.env['VITE_SENTRY_DSN'];

  if (dsn !== undefined) {
    startBrowserErrorReporting(dsn, {
      environment: import.meta.env.MODE,
      isExpected: isViewTransitionAbort,
    });
  }

  return reportBrowserError;
}
