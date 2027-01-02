import { join } from 'node:path';
import type { FeatureExample } from '@vers/feature';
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
const packageSchema = z.object({ tags: z.array(z.string()).default([]) });

// Finds each solo feature's examples by folder, so the simulator names no feature. An effect's
// examples are a function, and they hold no steps of a player.
export async function readExamples(modules: string): Promise<ReadonlyArray<FeatureExample>> {
  const files = new Bun.Glob('*/src/examples.ts').scan({ cwd: modules });

  const paths = await Array.fromAsync(files);

  const examples: Array<FeatureExample> = [];

  for (const path of paths.toSorted()) {
    const [folder = ''] = path.split('/');

    const manifest: unknown = await Bun.file(join(modules, folder, 'package.json')).json();

    // a completely offline game has no such feature
    if (packageSchema.parse(manifest).tags.includes('online')) {
      continue;
    }

    const source: unknown = await import(join(modules, path));

    const parsed = sourceSchema.safeParse(source);

    if (parsed.success) {
      examples.push(...parsed.data.examples);
    }
  }

  return examples;
}
