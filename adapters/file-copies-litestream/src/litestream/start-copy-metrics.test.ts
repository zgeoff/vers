import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { notesShape } from '../test-utils/notes-shape';
import { startCopyMetrics } from './start-copy-metrics';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'copy-metrics-'));

  const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);

  const provider = new MeterProvider({
    readers: [new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 })],
  });

  metrics.setGlobalMeterProvider(provider);

  onTestFinished(async () => {
    metrics.disable();

    await provider.shutdown();

    rmSync(directory, { recursive: true, force: true });
  });

  return {
    path: join(directory, 'game.db'),
    readPoints: async () => {
      exporter.reset();

      await provider.forceFlush();

      return exporter
        .getMetrics()
        .flatMap((batch) => batch.scopeMetrics)
        .flatMap((scope) => scope.metrics)
        .flatMap((metric) =>
          metric.dataPoints.map((point) => [metric.descriptor.name, point.attributes, point.value]),
        );
    },
  };
}

test('it reports a growing age while nothing has been copied', async () => {
  const ctx = setupTest();
  let nowMs = 1000;

  const stop = startCopyMetrics({
    shape: notesShape,
    path: ctx.path,
    clock: { now: () => nowMs },
  });

  onTestFinished(stop);

  nowMs = 91_000;

  const points = await ctx.readPoints();

  expect(points).toStrictEqual([['vers.files.copy_age', { file: 'game.db' }, 90_000]]);
});

test('it counts on from the last copy once the copier stops answering', async () => {
  const ctx = setupTest();
  let nowMs = 1000;

  const copier = Bun.serve({
    unix: `${ctx.path}.sock`,
    fetch: () => Response.json({ databases: [{ last_sync_at: '1970-01-01T00:01:00Z' }] }),
  });

  onTestFinished(() => copier.stop(true));

  const stop = startCopyMetrics({
    shape: notesShape,
    path: ctx.path,
    clock: { now: () => nowMs },
  });

  onTestFinished(stop);

  nowMs = 61_000;

  await ctx.readPoints();
  await copier.stop(true);

  nowMs = 121_000;

  const points = await ctx.readPoints();

  expect(points).toStrictEqual([['vers.files.copy_age', { file: 'game.db' }, 61_000]]);
});
