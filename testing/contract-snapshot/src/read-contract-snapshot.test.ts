import { expect, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { readContractSnapshot } from './read-contract-snapshot';

test('it holds each field deep in an answer', async () => {
  const note = z.strictObject({ title: z.string() });
  const list = oc.output(z.array(note));

  const text = await readContractSnapshot('notes', { list });

  const snapshot: unknown = JSON.parse(text);

  expect(snapshot).toHaveProperty(
    ['paths', '/list', 'post', 'responses', '200', 'content', 'application/json', 'schema'],
    {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' } },
        required: ['title'],
        additionalProperties: false,
      },
    },
  );
});

test('it holds the data of each declared error', async () => {
  const missing = z.strictObject({ id: z.string() });
  const read = oc.errors({ NOT_FOUND: { data: missing } }).output(z.string());

  const text = await readContractSnapshot('notes', { read });

  const snapshot: unknown = JSON.parse(text);

  expect(snapshot).toHaveProperty(['components', 'schemas', 'NotFound', 'properties', 'data'], {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id'],
    additionalProperties: false,
  });
});
