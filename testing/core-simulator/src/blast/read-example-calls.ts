import type { SoloExample } from '@vers/feature';
import { z } from 'zod';

export type ExampleCall = Extract<SoloExample['steps'][number], { kind: 'call' }>;

const callSchema = z.object({
  kind: z.literal('call'),
  feature: z.string(),
  name: z.string(),
  sent: z.json(),
});

const otherStep = z.object({ kind: z.enum(['fight', 'pass-time']) });
const stepSchema = z.union([callSchema, otherStep]);
const sourceSchema = z.object({ examples: z.array(z.object({ steps: z.array(stepSchema) })) });

// Finds each feature's examples by folder, so the simulator names no feature. An effect's examples
// are a function, and they hold no calls.
export async function readExampleCalls(modules: string): Promise<ReadonlyArray<ExampleCall>> {
  const paths = await Array.fromAsync(
    new Bun.Glob('*/src/examples.ts').scan({ cwd: modules, absolute: true }),
  );

  const calls: Array<ExampleCall> = [];

  for (const path of paths.toSorted()) {
    const source = sourceSchema.safeParse(await import(path));

    if (source.success) {
      const steps = source.data.examples.flatMap((example) => example.steps);

      calls.push(...steps.filter((step) => step.kind === 'call'));
    }
  }

  return calls;
}
