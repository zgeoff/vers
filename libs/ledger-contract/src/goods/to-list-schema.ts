import type { z } from 'zod';

// Zod's `.readonly()` freezes each parsed array, and Bun writes a frozen array as JSON several times
// slower. This makes the type read-only and leaves the array alone.
export function toListSchema<Item, Input>(
  schema: z.ZodType<Array<Item>, Array<Input>>,
): z.ZodType<ReadonlyArray<Item>, ReadonlyArray<Input>> {
  return schema;
}
