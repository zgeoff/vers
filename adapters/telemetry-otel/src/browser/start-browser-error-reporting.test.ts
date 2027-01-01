import { expect, onTestFinished, test } from 'bun:test';
import * as Sentry from '@sentry/browser';
import type { Event } from '@sentry/browser';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { reportBrowserError } from './report-browser-error';
import { startBrowserErrorReporting } from './start-browser-error-reporting';

test('it gives an event captured from a non-Error value no synthetic stack', async () => {
  const recorded: Array<Event> = [];

  startBrowserErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    environment: 'test',
    isExpected: () => false,
    disableDefaultIntegrations: true,
  });

  onTestFinished(async () => {
    await Sentry.close();
  });

  // a processor on this scope alone: a global one outlives the client and drops later tests' events
  Sentry.withScope((scope) => {
    scope.addEventProcessor((event) => {
      recorded.push(event);

      return null;
    });

    reportBrowserError('the avatar list is unreachable');
  });

  await waitFor(() => {
    expect(recorded).toHaveLength(1);
  });

  const exception = recorded[0]?.exception?.values?.[0];

  invariant(exception, 'the non-Error capture was recorded as an exception');

  expect(exception.stacktrace).toBeUndefined();
});
