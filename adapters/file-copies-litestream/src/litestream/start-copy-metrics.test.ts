import { expect, onTestFinished, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { openBunEngine } from '@vers/sqlite-bun';
import { notesShape } from '../test-utils/notes-shape';
import { readTestLitestream } from '../test-utils/read-test-litestream';
import { startCopyMetrics } from './start-copy-metrics';

test('it reports a growing age while nothing has been copied', async () => {
  const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);

  const provider = new MeterProvider({
    readers: [new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 })],
  });

  metrics.setGlobalMeterProvider(provider);

  onTestFinished(async () => {
    metrics.disable();

    await provider.shutdown();
  });

  let nowMs = 1000;

  const stop = startCopyMetrics({
    shape: notesShape,
    openEngine: openBunEngine,
    path: '/nowhere/game.db',
    waitMs: 0,
    litestream: readTestLitestream('/nowhere/game.db', '/nowhere/copies'),
    clock: { now: () => nowMs },
  });

  onTestFinished(stop);

  nowMs = 91_000;

  await provider.forceFlush();

  const points = exporter
    .getMetrics()
    .flatMap((batch) => batch.scopeMetrics)
    .flatMap((scope) => scope.metrics)
    .flatMap((metric) =>
      metric.dataPoints.map((point) => [metric.descriptor.name, point.attributes, point.value]),
    );

  expect(points).toStrictEqual([['vers.files.copy_age', { file: 'game.db' }, 90_000]]);
});
