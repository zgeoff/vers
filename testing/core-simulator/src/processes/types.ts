import type { Settings } from '@vers/service-http';
import { z } from 'zod';

export type ServiceName = Exclude<Settings['service'], 'accounts'>;

export const childMessage = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ready'), url: z.string() }),
  z.object({ kind: z.literal('timer'), id: z.int(), delayMs: z.number() }),
  z.object({ kind: z.literal('cancel'), id: z.int() }),
  z.object({ kind: z.literal('fault'), message: z.string() }),
]);

export type ChildMessage = z.infer<typeof childMessage>;

export const parentMessage = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fire'), id: z.int() }),

  // the process ends itself before the save that this counts down to
  z.object({ kind: z.literal('arm'), saves: z.int().positive() }),
]);

export type ParentMessage = z.infer<typeof parentMessage>;
