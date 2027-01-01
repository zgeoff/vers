import * as Sentry from '@sentry/browser';

export function reportBrowserError(cause: unknown): void {
  Sentry.captureException(cause);
}
