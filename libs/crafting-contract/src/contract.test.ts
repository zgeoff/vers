import { expect, test } from 'bun:test';
import { readContractSnapshot } from '@vers/contract-snapshot';
import snapshot from '../contract.json';
import { contract } from './contract';

test('it matches the committed snapshot', async () => {
  const text = await readContractSnapshot('crafting-contract', contract);

  const current: unknown = JSON.parse(text);

  expect(current).toStrictEqual(snapshot);
});
