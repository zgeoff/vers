import { expect, onTestFinished, test } from 'bun:test';
import { getLogger } from '@logtape/logtape';
import { updateEnv } from '@zgeoff/testing';
import { startTelemetry } from './start-telemetry';

test("it ships a service's log lines to the collector by the time it stops", async () => {
  const bodies: Array<string> = [];
  const stops: Array<() => Promise<void>> = [];

  const handleRequest = async (request: Request): Promise<Response> => {
    const bytes = await request.arrayBuffer();

    if (new URL(request.url).pathname === '/v1/logs') {
      // protobuf writes each string field as its raw UTF-8 bytes, so a decoded body shows them
      bodies.push(new TextDecoder().decode(bytes));
    }

    return Response.json({});
  };

  const collector = Bun.serve({ fetch: handleRequest, port: 0 });

  onTestFinished(async () => {
    await collector.stop();
  });

  updateEnv('OTEL_EXPORTER_OTLP_ENDPOINT', `http://127.0.0.1:${collector.port}`);
  updateEnv('SENTRY_DSN', undefined);

  await startTelemetry('accounts', (stop) => {
    stops.push(stop);
  });

  getLogger(['vers', 'accounts']).warn('email skipped past its deadline');

  await Promise.all(stops.map((stop) => stop()));

  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toIncludeMultiple(['accounts', 'email skipped past its deadline']);
});
