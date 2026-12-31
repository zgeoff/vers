import { dirname } from 'node:path';
import { leaveRoot } from '@vers/file-copies-litestream';
import { z } from 'zod';
import { copyAccountsFile } from './account-copy/copy-accounts-file';

const env = z.object({ DATABASE_URL: z.string().optional(), FILE: z.string() }).parse(process.env);

leaveRoot(dirname(env.FILE));

const copy = await copyAccountsFile({ databaseURL: env.DATABASE_URL, path: env.FILE });

console.log(JSON.stringify(copy));
