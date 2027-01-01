import { expect, test } from 'bun:test';
import { ORPCError, os } from '@orpc/server';
import { ReplacedError } from '@vers/sqlite';
import { createCallHandler } from './create-call-handler';

test.each([
  { name: 'a newer process has the file', error: new ReplacedError(), status: 503 },
  { name: 'a contract names the refusal', error: new ORPCError('INVALID_CODE'), status: 422 },
  { name: 'the call fails in any other way', error: new Error('disk full'), status: 500 },
])('it answers $status when $name', async (row) => {
  const handler = createCallHandler({ read: os.handler(() => Promise.reject(row.error)) });

  const request = new Request('http://game/services/read', { method: 'POST' });

  const result = await handler.handle(request, { prefix: '/services', context: {} });

  expect(result.response?.status).toBe(row.status);
});
