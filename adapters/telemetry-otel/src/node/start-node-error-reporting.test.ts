import { expect, onTestFinished, test } from 'bun:test';
import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';
import { readOpenTelemetryLinks } from '@vers/test-utils/bun';
import type { OpenTelemetryLink } from '@vers/test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { reportUnexpectedError } from '../report-unexpected-error';
import { setSentryHandleForTesting } from '../set-sentry-handle-for-testing';
import { startNodeErrorReporting } from './start-node-error-reporting';

function setupTest() {
  const recorded: Array<Readonly<ErrorEvent>> = [];
  const previousHandle = setSentryHandleForTesting(undefined);

  onTestFinished(async () => {
    setSentryHandleForTesting(previousHandle);

    await Sentry.close();
  });

  startNodeErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    environment: 'test',
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  return { recorded };
}

test('it sends an unexpected error to the error backend', async () => {
  const ctx = setupTest();

  reportUnexpectedError(new Error('Service Unavailable'));

  await waitFor(() => {
    expect(ctx.recorded).toHaveLength(1);
  });

  expect(ctx.recorded[0]?.environment).toBe('test');

  expect(ctx.recorded[0]?.exception?.values?.[0]).toMatchObject({
    type: 'Error',
    value: 'Service Unavailable',
  });
});

test('it leaves the session cookies off a web error event', async () => {
  const ctx = setupTest();

  Sentry.addIntegration(Sentry.requestDataIntegration());

  // Bun's node:http publishes no request-start channel, so this sets the request that the SDK's
  // http integration puts on a request's isolation scope under Node
  Sentry.withIsolationScope((scope) => {
    scope.setSDKProcessingMetadata({
      normalizedRequest: {
        headers: {
          accept: 'text/html',
          cookie: 'en_session=sealed-session; en_verification=sealed-code',
        },
        method: 'GET',
        url: 'http://localhost/account',
      },
    });

    reportUnexpectedError(new Error('Bad Gateway'));
  });

  await waitFor(() => {
    expect(ctx.recorded).toHaveLength(1);
  });

  // the SDK writes the keys it leaves empty as undefined, which the event's request type can't hold
  const request: unknown = ctx.recorded[0]?.request;

  expect(request).toStrictEqual({
    data: undefined,
    headers: { accept: 'text/html' },
    method: 'GET',
    query_string: undefined,
    url: 'http://localhost/account',
  });
});

// the SDK's Node http integration reads a request body only for the body types this list holds,
// and Bun's node:http publishes no request-start channel to drive that read
test('it reads no request body for a web error event', () => {
  setupTest();

  expect(Sentry.getClient()?.getDataCollectionOptions().httpBodies).toStrictEqual([]);
});

test('it gives a captured message no synthetic stack', async () => {
  const ctx = setupTest();

  Sentry.captureMessage('the session store is unreachable', 'error');

  await waitFor(() => {
    expect(ctx.recorded).toHaveLength(1);
  });

  invariant(ctx.recorded[0], 'the message was recorded');

  expect(ctx.recorded[0].exception).toBeUndefined();
});

// bun install links a package outside a Sentry package's OpenTelemetry range with no warning, and
// Bun's overrides don't reach an optional peer
test('it links each OpenTelemetry package that the SDK declares inside the range it declares', () => {
  expect(readOpenTelemetryLinks('@sentry/node', import.meta.dir)).toSatisfy(
    (links: Array<OpenTelemetryLink>) =>
      links.length > 0 && links.every((link) => Bun.semver.satisfies(link.version, link.range)),
  );
});
