import { expect, onTestFinished, spyOn, test } from 'bun:test';
import * as zod from 'zod/mini';
import { getEncounterKind } from './get-encounter-kind';

function setupTest() {
  const strictObject = spyOn(zod.z, 'strictObject');

  onTestFinished(() => {
    strictObject.mockRestore();
  });

  const int = spyOn(zod.z, 'int');

  onTestFinished(() => {
    int.mockRestore();
  });

  const literal = spyOn(zod.z, 'literal');

  onTestFinished(() => {
    literal.mockRestore();
  });

  return {
    countSchemas: () => [
      strictObject.mock.calls.length,
      int.mock.calls.length,
      literal.mock.calls.length,
    ],
  };
}

test('it finds a kind without building a schema, so a fight builds none', () => {
  const ctx = setupTest();

  getEncounterKind('waves');

  expect(ctx.countSchemas()).toStrictEqual([0, 0, 0]);
});

test('it refuses a kind of fight that does not exist', () => {
  expect(() => getEncounterKind('ambush')).toThrow('Unknown kind of fight: ambush');
});
