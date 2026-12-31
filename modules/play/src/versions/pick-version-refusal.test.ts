import { expect, test } from 'bun:test';
import { pickVersionRefusal } from './pick-version-refusal';

test.each([
  { name: 'a first start', role: 'opens', version: 1, tipVersion: null, goodForMs: 1 },
  { name: 'a start under a newer version', role: 'opens', version: 3, tipVersion: 2, goodForMs: 1 },
  {
    name: 'a start in the days of its version',
    role: 'opens',
    version: 2,
    tipVersion: 2,
    goodForMs: 1,
  },
  {
    name: 'the end of a stage after its days',
    role: 'closes',
    version: 2,
    tipVersion: 2,
    goodForMs: 0,
  },
  {
    name: 'a choice during a stage after its days',
    role: 'other',
    version: 2,
    tipVersion: 2,
    goodForMs: 0,
  },
] as const)('it takes $name', (row) => {
  const entry = { id: 'entry', role: row.role, version: row.version };
  const isStageOpen = row.role !== 'opens';

  expect(pickVersionRefusal(entry, { ...row, isOwnFormat: true, isStageOpen })).toBeNull();
});

test.each([
  { name: 'a start below the last version', role: 'opens', version: 1, isStageOpen: false },
  { name: 'a close below its opening', role: 'closes', version: 1, isStageOpen: true },
] as const)('it refuses $name as going back', (row) => {
  const entry = { id: 'entry', role: row.role, version: row.version };

  const refusal = pickVersionRefusal(entry, {
    isOwnFormat: true,
    isStageOpen: row.isStageOpen,
    goodForMs: 1,
    tipVersion: 2,
  });

  expect(refusal).toStrictEqual({ kind: 'never', fromID: 'entry', reason: 'version-went-back' });
});

test.each([
  { name: 'a start after its days', role: 'opens', version: 2, isStageOpen: false },
  { name: 'a start over a stage after its days', role: 'opens', version: 2, isStageOpen: true },
  { name: 'a close under another ended version', role: 'closes', version: 3, isStageOpen: true },
  { name: 'a choice between stages after its days', role: 'other', version: 2, isStageOpen: false },
] as const)('it refuses $name as expired', (row) => {
  const entry = { id: 'entry', role: row.role, version: row.version };

  const refusal = pickVersionRefusal(entry, {
    isOwnFormat: true,
    isStageOpen: row.isStageOpen,
    goodForMs: 0,
    tipVersion: 2,
  });

  expect(refusal).toStrictEqual({ kind: 'never', fromID: 'entry', reason: 'version-expired' });
});

test('it refuses a choice during a stage under a newer version, which the stage could not close behind', () => {
  const entry = { id: 'entry', role: 'other', version: 3 } as const;

  const refusal = pickVersionRefusal(entry, {
    isOwnFormat: true,
    isStageOpen: true,
    goodForMs: 1,
    tipVersion: 2,
  });

  expect(refusal).toStrictEqual({ kind: 'never', fromID: 'entry', reason: 'malformed' });
});

test('it refuses the end of a stage of another play format', () => {
  const entry = { id: 'entry', role: 'closes', version: 2 } as const;

  const refusal = pickVersionRefusal(entry, {
    isOwnFormat: false,
    isStageOpen: true,
    goodForMs: 1,
    tipVersion: 2,
  });

  expect(refusal).toStrictEqual({ kind: 'never', fromID: 'entry', reason: 'version-expired' });
});
