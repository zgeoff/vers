import { z } from 'zod';

// what a test sets on the device's side, which follows it
export const controlSchema = z.strictObject({
  number: z.int(),

  // how far the device's clock runs ahead of the real one
  offsetMs: z.number(),

  // the device dies in the middle of the save that writes this row, after that many of its table
  dieAt: z.strictObject({ table: z.string(), after: z.int() }).nullable(),
  isDiskFull: z.boolean(),
});
