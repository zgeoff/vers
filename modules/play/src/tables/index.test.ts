import { expect, test } from 'bun:test';
import { removeHoldTerms } from '@vers/ledger/tables';
import { gameShape } from './index';

test("it ends a restore with the ledger's own statement", () => {
  const restored: Array<string> = [];
  const expected: Array<string> = [];

  gameShape.onRestore((sql) => {
    restored.push(sql);

    return [];
  }, 42);

  removeHoldTerms((sql) => {
    expected.push(sql);

    return [];
  });

  expect(restored.slice(-1)).toStrictEqual(expected);
});
