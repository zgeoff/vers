import { featuresShape } from '@vers/feature/tables';
import { runServerFile } from '@vers/file-copies-litestream';
import { openBunEngine } from '@vers/sqlite-bun';
import { startMetricsExport } from '@vers/telemetry-otel/otel';

await runServerFile({
  shape: featuresShape,
  waitMs: 0,
  openEngine: openBunEngine,
  startMetricsExport,
});
