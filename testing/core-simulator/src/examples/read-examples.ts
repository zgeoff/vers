import type { SoloExample } from '@vers/feature';
import { z } from 'zod';

const stepSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('call'),
    feature: z.string(),
    name: z.string(),
    sent: z.json(),
  }),
  z.object({ kind: z.literal('fight'), activityID: z.string(), nodeID: z.string() }),
  z.object({ kind: z.literal('pass-time'), ms: z.int() }),
]);

const exampleSchema = z.object({ name: z.string(), steps: z.array(stepSchema) });
const sourceSchema = z.object({ examples: z.array(exampleSchema) });

// Finds each feature's examples by folder, so the simulator names no feature. An effect's examples
// are a function, and they hold no steps of a player.
export async function readExamples(modules: string): Promise<ReadonlyArray<SoloExample>> {
  const files = new Bun.Glob('*/src/examples.ts').scan({ cwd: modules, absolute: true });

  const paths = await Array.fromAsync(files);

  const examples: Array<SoloExample> = [];

  for (const path of paths.toSorted()) {
    const source: unknown = await import(path);

    const parsed = sourceSchema.safeParse(source);

    if (parsed.success) {
      examples.push(...parsed.data.examples);
    }
  }

  return examples;
}
