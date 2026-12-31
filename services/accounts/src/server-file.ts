import { runServerFile } from '@vers/file-copies-litestream';
import { openBunEngine } from '@vers/sqlite-bun';
import { startMetricsExport } from '@vers/telemetry-otel/otel';
import { accountsShape } from './tables';

await runServerFile({
  shape: accountsShape,
  waitMs: 0,
  openEngine: openBunEngine,
  startMetricsExport,
});
