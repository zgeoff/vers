import { z } from 'zod';
import type { Fault } from './types';

const step = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('call'),
    feature: z.string(),
    name: z.string(),
    sent: z.json(),
  }),
  z.strictObject({ kind: z.literal('fight'), activityID: z.string(), nodeID: z.string() }),
  z.looseObject({ kind: z.literal('pass-time') }).transform((input, context) => {
    const duration = z.int().nonnegative().safeParse(input['ms']);

    if (!duration.success || Object.keys(input).length !== 2) {
      context.addIssue({ code: 'custom', message: 'Expected a duration in milliseconds.' });

      return z.NEVER;
    }

    return { kind: input.kind, durationMs: duration.data };
  }),
]);

const examples = z.array(z.strictObject({ name: z.string(), steps: z.array(step) }));

interface OnlineRun {
  avatarID: string;
  readRows: (feature: string, avatarID: string) => number;
  runStep: (input: z.infer<typeof step>) => Promise<void>;
  close: () => Promise<void>;
}

export async function runFeatureExamples(
  feature: string,
  source: unknown,
  start?: () => Promise<OnlineRun>,
): Promise<Array<Fault>> {
  const parsed = examples.safeParse(source);

  if (!parsed.success) {
    return [
      { check: 10, message: `${feature} must export an examples array from src/examples.ts.` },
    ];
  }

  if (!start) {
    throw new Error(`check 10 — Connect the online example host before registering ${feature}`);
  }

  let wrote = false;

  for (const example of parsed.data) {
    const run = await start();

    try {
      if (run.readRows(feature, run.avatarID) !== 0) {
        throw new Error(`check 10 — Start ${example.name} with a fresh avatar.`);
      }

      for (const input of example.steps) {
        await run.runStep(input);

        if (run.readRows(feature, run.avatarID) > 0) {
          wrote = true;
        }
      }
    } finally {
      await run.close();
    }
  }

  return wrote
    ? []
    : [{ check: 10, message: `${feature} needs an example that writes its own row.` }];
}
