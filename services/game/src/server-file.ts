import { runServerFile } from '@vers/file-copies-litestream';
import { gameShape } from '@vers/play/tables';
import { openBunEngine } from '@vers/sqlite-bun';
import { startMetricsExport } from '@vers/telemetry-otel/otel';

// A player's yes lasts 10 minutes, and a restored game has forgotten the ones that it used. The
// extra minute covers the time that the old game takes to stop.
await runServerFile({
  shape: gameShape,
  waitMs: 11 * 60_000,
  openEngine: openBunEngine,
  startMetricsExport,
});
