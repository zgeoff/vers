import { isAbsolute } from 'node:path';
import { z } from 'zod';

export const serverFileShape = {
  FILE: z.string().refine(isAbsolute, 'is not an absolute path'),
  COPIES_URL: z.url({ protocol: /^s3$/u, error: 'is not an s3:// URL' }),
  LITESTREAM_ACCESS_KEY_ID: z.string().min(1),
  LITESTREAM_SECRET_ACCESS_KEY: z.string().min(1),
};
