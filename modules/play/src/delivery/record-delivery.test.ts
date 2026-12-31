import { expect, onTestFinished, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { recordDelivery } from './record-delivery';

test('it counts the deliveries that stopped by outcome and reason, and leaves out the rest', async () => {
  const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);

  const provider = new MeterProvider({
    readers: [new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 })],
  });

  metrics.setGlobalMeterProvider(provider);

  onTestFinished(async () => {
    metrics.disable();

    await provider.shutdown();
  });

  recordDelivery({ kind: 'landed' });
  recordDelivery({ kind: 'resend' });
  recordDelivery({ kind: 'wait', reason: 'not-enough-time', retryAfterMs: 1000 });
  recordDelivery({ kind: 'wait', reason: 'not-enough-time', retryAfterMs: 2000 });
  recordDelivery({ kind: 'never', reason: 'malformed', fromID: 'a' });
  recordDelivery({ kind: 'history-ended', reason: 'taken-over', historyID: 'a' });

  await provider.forceFlush();

  const counted = exporter
    .getMetrics()
    .flatMap((page) => page.scopeMetrics)
    .flatMap((scope) => scope.metrics)
    .filter((row) => row.descriptor.name === 'vers.play.stopped_deliveries')
    .flatMap((row) => row.dataPoints.map((point) => [point.attributes, point.value]));

  expect(counted).toStrictEqual([
    [{ outcome: 'wait', reason: 'not-enough-time' }, 2],
    [{ outcome: 'never', reason: 'malformed' }, 1],
    [{ outcome: 'history-ended', reason: 'taken-over' }, 1],
  ]);
});
