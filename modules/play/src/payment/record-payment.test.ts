import { expect, onTestFinished, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { gameShape } from '../tables';

test('it observes payment state until shutdown and counts holds and retries by cause', async () => {
  const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);

  const provider = new MeterProvider({
    readers: [new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 })],
  });

  metrics.setGlobalMeterProvider(provider);

  onTestFinished(async () => {
    metrics.disable();

    await provider.shutdown();
  });

  const payment = await import('./record-payment');

  const opened = openFile(openBunEngine(':memory:'), gameShape);

  if (opened.kind !== 'opened') {
    throw new Error('Expected a fresh game');
  }

  const file = opened.file;

  onTestFinished(() => {
    file.close();
  });

  let reads = 0;

  const stop = payment.startPaymentMetrics(
    {
      read(query) {
        reads++;

        return file.read(query);
      },
    },
    { now: () => 100 },
  );

  payment.recordPayment(1);
  payment.recordRetry('busy');

  await provider.forceFlush();

  const read = () =>
    exporter
      .getMetrics()
      .at(-1)
      ?.scopeMetrics.flatMap((scope) => scope.metrics);

  const points = (name: string) =>
    read()?.find((row) => row.descriptor.name === `vers.play.${name}`)?.dataPoints;

  expect(points('holds')?.[0]?.attributes).toStrictEqual({ rules_version: 1 });
  expect(points('retries')?.[0]?.attributes).toStrictEqual({ reason: 'busy' });

  for (const name of ['unsettled', 'oldest_age', 'held_avatars']) {
    expect(points(name)?.[0]?.value).toBe(0);
  }

  expect(reads).toBe(1);

  stop();

  await provider.forceFlush();

  expect(reads).toBe(1);
});

test('it logs a failed read of the payment backlog', async () => {
  const logs = createInMemoryLogs({ lowestLevel: 'error' });

  const provider = new MeterProvider({
    readers: [
      new PeriodicExportingMetricReader({
        exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE),
        exportIntervalMillis: 3_600_000,
      }),
    ],
  });

  metrics.setGlobalMeterProvider(provider);

  onTestFinished(async () => {
    metrics.disable();

    await provider.shutdown();
  });

  const payment = await import('./record-payment');

  const stop = payment.startPaymentMetrics(
    {
      read: () => {
        throw new Error('disk failed');
      },
    },
    { now: () => 100 },
  );

  onTestFinished(stop);

  await provider.forceFlush();

  expect(logs.records.map((record) => [record.rawMessage, record.properties])).toStrictEqual([
    ['Failed to observe payment backlog', { error: new Error('disk failed') }],
  ]);
});
