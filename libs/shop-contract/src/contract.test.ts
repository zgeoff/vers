import { expect, test } from 'bun:test';
import { readContractSnapshot } from '@vers/contract-snapshot';
import snapshot from '../contract.json';
import { contract } from './contract';

test('it matches the committed snapshot', async () => {
  const current = await readContractSnapshot('shop-contract', contract);

  expect(JSON.parse(current)).toStrictEqual(snapshot);
});
