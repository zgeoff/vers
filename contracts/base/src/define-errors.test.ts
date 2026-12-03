import { expect, expectTypeOf, test } from 'bun:test';
import * as z from 'zod';
import { defineErrors } from './define-errors';

test('it returns the error map unchanged', () => {
  const errors = defineErrors({
    NOT_FOUND: { data: z.object({}), message: 'Not found' },
    RESET_TOKEN_EXPIRED: { data: z.object({}), message: 'Expired', status: 410 },
  });

  expect(errors.NOT_FOUND.message).toBe('Not found');
  expect(errors.RESET_TOKEN_EXPIRED.status).toBe(410);
});

test('it rejects a bespoke code without a status at compile time', () => {
  const withoutStatus = { RESET_TOKEN_EXPIRED: { data: z.object({}), message: 'Expired' } };

  const withStatus = {
    RESET_TOKEN_EXPIRED: { data: z.object({}), message: 'Expired', status: 410 },
  };

  expectTypeOf(withoutStatus).not.toExtend<
    Parameters<typeof defineErrors<typeof withoutStatus>>[0]
  >();

  expectTypeOf(withStatus).toExtend<Parameters<typeof defineErrors<typeof withStatus>>[0]>();
});

test('it rejects a canonical code that restates its built-in status at compile time', () => {
  const restated = { NOT_FOUND: { data: z.object({}), message: 'Not found', status: 404 } };
  const plain = { NOT_FOUND: { data: z.object({}), message: 'Not found' } };

  expectTypeOf(restated).not.toExtend<Parameters<typeof defineErrors<typeof restated>>[0]>();
  expectTypeOf(plain).toExtend<Parameters<typeof defineErrors<typeof plain>>[0]>();
});
