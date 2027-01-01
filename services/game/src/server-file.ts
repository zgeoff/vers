import { runServerFile } from '@vers/file-copies-litestream';
import { YES_LASTS_MS } from '@vers/ledger-contract';
import { gameShape } from '@vers/play/tables';
import { openBunEngine } from '@vers/sqlite-bun';
import { startMetricsExport } from '@vers/telemetry-otel/otel';

// A restored game has forgotten which yeses it used, so it waits until the last of them has ended.
// The extra minute covers the time that the old game takes to stop.
await runServerFile({
  shape: gameShape,
  waitMs: YES_LASTS_MS + 60_000,
  openEngine: openBunEngine,
  startMetricsExport,
});
