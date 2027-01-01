import type { SoloExample } from '@vers/feature';
import { z } from 'zod';

export type ExampleCall = Extract<SoloExample['steps'][number], { kind: 'call' }>;

const callSchema = z.object({
  kind: z.literal('call'),
  feature: z.string(),
  name: z.string(),
  sent: z.json(),
});

const otherSchema = z.object({ kind: z.enum(['fight', 'pass-time']) });
const exampleSchema = z.object({ steps: z.array(z.union([callSchema, otherSchema])) });
const sourceSchema = z.object({ examples: z.array(exampleSchema) });

// Finds each feature's examples by folder, so the simulator names no feature. An effect's examples
// are a function, and they hold no calls.
export async function readExampleCalls(modules: string): Promise<ReadonlyArray<ExampleCall>> {
  const files = new Bun.Glob('*/src/examples.ts').scan({ cwd: modules, absolute: true });

  const paths = await Array.fromAsync(files);

  const calls: Array<ExampleCall> = [];

  for (const path of paths.toSorted()) {
    const source: unknown = await import(path);

    const parsed = sourceSchema.safeParse(source);

    if (parsed.success) {
      const steps = parsed.data.examples.flatMap((example) => example.steps);

      calls.push(...steps.filter((step) => step.kind === 'call'));
    }
  }

  return calls;
}
