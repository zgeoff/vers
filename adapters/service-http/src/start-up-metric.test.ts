import { expect, onTestFinished, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { startUpMetric } from './start-up-metric';

function setupTest() {
  const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);

  const provider = new MeterProvider({
    readers: [new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 })],
  });

  metrics.setGlobalMeterProvider(provider);

  onTestFinished(async () => {
    metrics.disable();

    await provider.shutdown();
  });

  const readUp = async () => {
    await provider.forceFlush();

    return exporter
      .getMetrics()
      .flatMap((resource) => resource.scopeMetrics)
      .flatMap((scope) => scope.metrics)
      .filter((metric) => metric.descriptor.name === 'vers.service.up')
      .flatMap((metric) =>
        metric.dataPoints.map((point) => [point.attributes['service'], point.value]),
      );
  };

  return { readUp };
}

test('it says that the keys service itself is up', async () => {
  const ctx = setupTest();

  onTestFinished(startUpMetric({ service: 'keys', urls: {} }));

  const up = await ctx.readUp();

  expect(up).toStrictEqual([['keys', 1]]);
});

test.each([
  { title: 'is up', service: 'replay', status: 200, value: 1 },
  { title: 'fails', service: 'replay', status: 500, value: 0 },
  { title: 'is another service', service: 'keys', status: 200, value: 0 },
])('it says for the game that a replay service $title', async (row) => {
  const ctx = setupTest();

  const replay = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => Response.json({ service: row.service }, { status: row.status }),
  });

  onTestFinished(() => replay.stop(true));
  onTestFinished(startUpMetric({ service: 'game', urls: { REPLAY_URL: replay.url.href } }));

  const up = await ctx.readUp();

  expect(up).toStrictEqual([
    ['game', 1],
    ['replay', row.value],
  ]);
});

test('it says that a replay service that answers no call is down', async () => {
  const ctx = setupTest();

  onTestFinished(startUpMetric({ service: 'game', urls: { REPLAY_URL: 'http://127.0.0.1:1' } }));

  const up = await ctx.readUp();

  expect(up).toStrictEqual([
    ['game', 1],
    ['replay', 0],
  ]);
});
