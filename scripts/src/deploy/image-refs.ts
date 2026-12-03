import { z } from 'zod';

// what the manifest job resolves once, so the full-stack gate and every cutover leg read the same
// refs: `stack` holds the ref of every app the gate boots, and `ship` holds the ref that a stale
// app's cutover deploys, which is the image this run stored for the commit, pinned by digest
export const imageRefsSchema = z.object({
  ship: z.record(z.string(), z.string()),
  stack: z.record(z.string(), z.string()),
});

export type ImageRefs = z.infer<typeof imageRefsSchema>;
