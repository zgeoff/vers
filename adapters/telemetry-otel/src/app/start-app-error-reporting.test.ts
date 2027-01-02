import { expect, onTestFinished, test } from 'bun:test';
import * as Sentry from '@sentry/bun';
import { flushErrorReports } from '../flush-error-reports';
import { reportUnexpectedError } from '../report-unexpected-error';
import { sentryHandle } from '../sentry-handle';
import { setSentryHandleForTesting } from '../set-sentry-handle-for-testing';
import { startAppErrorReporting } from './start-app-error-reporting';

function setupTest() {
  const sent: Array<string> = [];

  const backend = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const text = await request.text();

      sent.push(text);

      return Response.json({});
    },
  });

  const previousHandle = sentryHandle.current;

  onTestFinished(async () => {
    setSentryHandleForTesting(previousHandle);

    // the SDK leaves its own on the process, which would end a later test's run
    process.removeAllListeners('uncaughtException');
    process.removeAllListeners('unhandledRejection');

    await Sentry.close();
    await backend.stop(true);
  });

  return { dsn: `http://key@127.0.0.1:${backend.port}/1`, sent };
}

test.each([
  { engine: 'WebKit', stack: 'openSave@tauri://localhost/assets/index.js:3:1045' },
  {
    engine: 'Chromium',
    stack: 'Error: It broke\n    at openSave (tauri://localhost/assets/index.js:3:1045)',
  },
])('it sends where a fault of a page in $engine happened', async (row) => {
  const ctx = setupTest();

  startAppErrorReporting(ctx.dsn, {
    environment: 'desktop',
    release: 'desktop-12',
    homeFolder: '/home/sage',
  });

  const fault = new Error('It broke');

  fault.stack = row.stack;

  reportUnexpectedError(fault);

  await flushErrorReports();

  const event: unknown = JSON.parse(ctx.sent[0]?.trimEnd().split('\n').at(-1) ?? 'null');

  expect(event).toMatchObject({
    exception: {
      values: [{ stacktrace: { frames: [{ function: 'openSave', lineno: 3, colno: 1045 }] } }],
    },
  });
});

test('it sends a fault and its cause, with no name of the computer or of the home folder', async () => {
  const ctx = setupTest();

  startAppErrorReporting(ctx.dsn, {
    environment: 'desktop',
    release: 'desktop-12',
    homeFolder: '/home/sage',
  });

  reportUnexpectedError(
    new Error('The save stopped', { cause: new Error("ENOENT: open '/home/sage/vers/play.db'") }),
  );

  await flushErrorReports();

  // an envelope holds its event on the last line
  const event: unknown = JSON.parse(ctx.sent[0]?.trimEnd().split('\n').at(-1) ?? 'null');

  expect(ctx.sent).toHaveLength(1);
  expect(event).not.toHaveProperty('server_name');

  expect(event).toMatchObject({
    environment: 'desktop',
    release: 'desktop-12',
    exception: {
      values: [
        { type: 'Error', value: "ENOENT: open '~/vers/play.db'" },
        { type: 'Error', value: 'The save stopped' },
      ],
    },
  });
});
