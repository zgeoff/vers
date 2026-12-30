import { runServerFile } from '@vers/file-copies-litestream';
import { gameShape } from '@vers/play/tables';

// A player's yes lasts 10 minutes, and a restored game has forgotten the ones that it used. The
// extra minute covers the time that the old game takes to stop.
await runServerFile({ shape: gameShape, waitMs: 11 * 60_000 });
