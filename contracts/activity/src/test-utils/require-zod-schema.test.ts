import { expect, test } from 'bun:test';
import * as z from 'zod';
import { requireZodSchema } from './require-zod-schema';

test('it returns the first schema a procedure declares', () => {
  const schema = z.object({ id: z.string() });

  expect(requireZodSchema([schema])).toBe(schema);
});

test('it throws for a procedure with no schema', () => {
  expect(() => requireZodSchema(undefined)).toThrowWithMessage(Error, /declares no zod schema/u);
});
