import { expect, onTestFinished, spyOn, test } from 'bun:test';
import * as zod from 'zod/mini';
import { getEncounterKind } from './get-encounter-kind';

test('it finds a kind without building a schema, so a fight builds none', () => {
  const strictObject = spyOn(zod.z, 'strictObject');
  const int = spyOn(zod.z, 'int');

  onTestFinished(() => {
    strictObject.mockRestore();
    int.mockRestore();
  });

  getEncounterKind('waves');

  expect([strictObject.mock.calls.length, int.mock.calls.length]).toStrictEqual([0, 0]);
});

test('it refuses a kind of fight that does not exist', () => {
  expect(() => getEncounterKind('ambush')).toThrow('Unknown kind of fight: ambush');
});
