import { expect, expectTypeOf, test } from 'bun:test';
import * as z from 'zod';
import { defineErrors } from './define-errors';

test('it returns the error map unchanged', () => {
  const errors = defineErrors({
    NOT_FOUND: { data: z.object({}), message: 'Not found' },
    RESET_TOKEN_EXPIRED: { data: z.object({}), message: 'Expired' },
  });

  expect(errors.NOT_FOUND.message).toBe('Not found');
  expect(errors.RESET_TOKEN_EXPIRED.message).toBe('Expired');
});

test('it rejects a code that no status maps to at compile time', () => {
  const unmapped = { LANTERN_EXTINGUISHED: { data: z.object({}), message: 'Out' } };
  const mapped = { RESET_TOKEN_EXPIRED: { data: z.object({}), message: 'Expired' } };

  expectTypeOf(unmapped).not.toExtend<Parameters<typeof defineErrors<typeof unmapped>>[0]>();
  expectTypeOf(mapped).toExtend<Parameters<typeof defineErrors<typeof mapped>>[0]>();
});

test('it rejects an error that states its own status at compile time', () => {
  const restated = { NOT_FOUND: { data: z.object({}), message: 'Not found', status: 404 } };
  const plain = { NOT_FOUND: { data: z.object({}), message: 'Not found' } };

  expectTypeOf(restated).not.toExtend<Parameters<typeof defineErrors<typeof restated>>[0]>();
  expectTypeOf(plain).toExtend<Parameters<typeof defineErrors<typeof plain>>[0]>();
});
