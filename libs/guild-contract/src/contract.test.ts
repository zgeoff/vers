import { expect, test } from 'bun:test';
import { readContractSnapshot } from '@vers/contract-snapshot';
import snapshot from '../contract.json';
import { contract, guildNameSchema } from './contract';

test('it matches the committed snapshot', async () => {
  const text = await readContractSnapshot('guild-contract', contract);

  const current: unknown = JSON.parse(text);

  expect(current).toStrictEqual(snapshot);
});

test.each(['Ash', 'The Iron Wolves'])('#guildNameSchema takes %p', (name) => {
  expect(guildNameSchema.safeParse(name).success).toBe(true);
});

test.each(['', 'As', 'Ash ', 'The  Wolves', 'Wolves 2', 'The Very Long Name Of Wolves'])(
  '#guildNameSchema refuses %p',
  (name) => {
    expect(guildNameSchema.safeParse(name).success).toBe(false);
  },
);
