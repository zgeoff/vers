import { featuresShape } from '@vers/feature/tables';
import { runServerFile } from '@vers/file-copies-litestream';

await runServerFile({ shape: featuresShape, waitMs: 0 });
