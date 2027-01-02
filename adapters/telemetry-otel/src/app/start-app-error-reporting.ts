import { defaultStackParser as readBrowserStack } from '@sentry/browser';
import * as Sentry from '@sentry/bun';
import { sentryHandle } from '../sentry-handle';

interface StartAppErrorReportingOptions {
  readonly environment: string;
  readonly release: string;

  // its name can be the player's own, so no report holds it
  readonly homeFolder: string;
}

// Reports the faults of a program on a player's computer, with nothing that names the player or the
// computer. A fault that nothing catches is reported too, and then ends the program.
export function startAppErrorReporting(
  dsn: string,
  options: Readonly<StartAppErrorReportingOptions>,
): void {
  Sentry.init({
    dsn,
    environment: options.environment,
    release: options.release,
    includeServerName: false,
    attachStacktrace: false,

    // a fault of the window's page on Linux comes with the stack of WebKit, which the SDK for Bun
    // reads none of. It starts at the first line, where the other kind has the message.
    stackParser: (stack, skipFirstLines) => {
      const frames = Sentry.defaultStackParser(stack, skipFirstLines);

      return frames.length > 0 ? frames : readBrowserStack(stack);
    },

    // the error backend discards client reports
    sendClientReports: false,

    // the SDK's own set adds what the computer is and what the program did before the fault
    defaultIntegrations: false,
    integrations: [
      Sentry.linkedErrorsIntegration(),
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
    ],
    beforeSend: (event) => {
      for (const exception of event.exception?.values ?? []) {
        if (exception.value !== undefined) {
          exception.value = exception.value.replaceAll(options.homeFolder, '~');
        }
      }

      return event;
    },
  });

  sentryHandle.current = Sentry;
}
