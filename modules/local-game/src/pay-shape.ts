import { nameSchema } from '@vers/ledger-contract';
import type { StagePay } from '@vers/rules';
import { z } from 'zod';

type FigureName = StagePay['figures'][number]['name'];

// the rules wrote the name, and another version of them can know names that this app doesn't
const figureName = z.custom<FigureName>((name) => nameSchema.safeParse(name).success);
const drop = z.strictObject({ enemy: nameSchema, count: z.int().nonnegative() });
const mark = z.strictObject({ name: nameSchema, grantID: z.string() });
const figure = z.strictObject({ name: figureName, subject: z.string(), amount: z.number() });

// what the rules state that a closed fight pays, as a saved entry holds it
export const payShape: z.ZodType<StagePay> = z.strictObject({
  drops: z.array(drop),
  marks: z.array(mark),
  figures: z.array(figure),
});
