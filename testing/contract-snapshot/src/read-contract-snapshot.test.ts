import { expect, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { readContractSnapshot } from './read-contract-snapshot';

test('it changes when a field deep in an answer changes', async () => {
  const titled = z.strictObject({ title: z.string() });
  const named = z.strictObject({ name: z.string() });

  const before = await readContractSnapshot('notes', { list: oc.output(z.array(titled)) });
  const after = await readContractSnapshot('notes', { list: oc.output(z.array(named)) });

  expect(after).not.toBe(before);
});

test('it holds each declared error beside the answer', async () => {
  const note = z.strictObject({ id: z.string() });

  const plain = await readContractSnapshot('notes', { read: oc.output(note) });

  const refusing = await readContractSnapshot('notes', {
    read: oc.errors({ NOT_FOUND: { data: note } }).output(note),
  });

  expect(refusing).not.toBe(plain);
});
