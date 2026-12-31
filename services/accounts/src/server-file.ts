import { runServerFile } from '@vers/file-copies-litestream';
import { accountsShape } from './tables';

await runServerFile({ shape: accountsShape, waitMs: 0 });
