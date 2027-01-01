import { expect, test } from 'bun:test';
import { isRecord } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { importRules } from './import-rules';

test('it gives the exports of a source that is in no file', async () => {
  const rules = await importRules("export const name = 'Brännölja';");

  invariant(isRecord(rules));

  expect({ ...rules }).toStrictEqual({ name: 'Brännölja' });
});

test('it rejects a source that is no module', async () => {
  await expect(importRules('export const =')).rejects.toThrow();
});
