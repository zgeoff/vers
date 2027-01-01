import { expect, test } from 'bun:test';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { pickAbsence } from './pick-absence';

test('it gives the first time away that the player has not been told of', () => {
  const first = buildMockClose({ entryID: 'b', absenceID: 'first' });

  const absence = pickAbsence({
    generation: 0,
    absence: { id: 'second', fromMs: 0, cutoffMs: 9, skippedMs: 60_000 },
    closes: [
      buildMockClose({ entryID: 'a', absenceID: 'before', seen: true }),
      first,
      buildMockClose({ entryID: 'c', absenceID: 'second' }),
      buildMockClose({ entryID: 'd', absenceID: null }),
    ],
    levelUps: [
      { absenceID: 'first', count: 2 },
      { absenceID: 'second', count: 5 },
    ],
  });

  expect(absence).toStrictEqual({
    absenceID: 'first',
    closes: [first],
    skippedMs: 0,
    levels: 2,
  });
});

test('it gives the time that did not play of the last time away', () => {
  const close = buildMockClose({ absenceID: 'last' });

  const absence = pickAbsence({
    generation: 0,
    absence: { id: 'last', fromMs: 0, cutoffMs: 9, skippedMs: 60_000 },
    closes: [close],
    levelUps: [],
  });

  expect(absence).toStrictEqual({
    absenceID: 'last',
    closes: [close],
    skippedMs: 60_000,
    levels: 0,
  });
});

test('it gives nothing while the player is still away', () => {
  const absence = pickAbsence({
    generation: 0,
    absence: { id: 'last', fromMs: 0, cutoffMs: null, skippedMs: 0 },
    closes: [buildMockClose({ absenceID: 'last' })],
    levelUps: [],
  });

  expect(absence).toBeNull();
});

test('it tells of a time away that skipped all of its play', () => {
  const absence = pickAbsence({
    generation: 0,
    absence: { id: 'last', fromMs: 0, cutoffMs: 9, skippedMs: 60_000 },
    closes: [],
    levelUps: [],
  });

  expect(absence).toStrictEqual({ absenceID: 'last', closes: [], skippedMs: 60_000, levels: 0 });
});
