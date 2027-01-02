import { expect, test } from 'bun:test';
import { ORPCError, ResponseError } from '@orpc/client';
import { readErrorStatus } from './read-error-status';

test('it reads the status of the response a client decoded the error from', () => {
  const error = new ORPCError('CONFLICT', {
    cause: new ResponseError({ response: { headers: {}, status: 502 } }),
  });

  expect(readErrorStatus(error)).toBe(502);
});

test.each([
  { code: 'NOT_FOUND', status: 404 },
  { code: 'TRANSACTION_MISMATCH', status: 422 },
  { code: 'LANTERN_EXTINGUISHED', status: 500 },
])('it reads $status for a $code error that no response carried', (row) => {
  expect(readErrorStatus(new ORPCError(row.code))).toBe(row.status);
});
