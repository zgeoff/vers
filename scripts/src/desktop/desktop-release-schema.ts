import { z } from 'zod';

const fileSchema = z.object({
  // of a file beside this one in the release
  name: z.string().regex(/^[\w-][\w.-]*$/u),
  sha256: z.string().regex(/^[\da-f]{64}$/u),
});

// What a release of the desktop app holds, in its `desktop.json`. Each app reads the newest one.
export const desktopReleaseSchema = z.object({
  // higher in each later release
  build: z.int().positive(),
  files: z.object({ linux: fileSchema, windows: fileSchema }),
});
