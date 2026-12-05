import { z } from 'zod';

// what the manifest job resolves once, so the full-stack gate, every cutover leg and verify read the
// same facts: `images` holds the ref of every app the gate boots, which is the image this run
// pushed for the commit, pinned by digest, and `stale` names the apps whose rollout this run ships
export const imageRefsSchema = z.object({
  images: z.record(z.string(), z.string()),
  stale: z.array(z.string()),
});

export type ImageRefs = z.infer<typeof imageRefsSchema>;
