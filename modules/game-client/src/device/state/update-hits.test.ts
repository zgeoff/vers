import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { updateHits } from './update-hits';

test('it shows each hit that took life, from the frame it came in', () => {
  const hits = updateHits(
    [],
    buildMockFrame({
      hits: [
        { by: 'avatar-0', to: 'wolf', effect: null, lostMilli: 12_000 },
        { by: 'wolf', to: 'avatar-0', effect: null, lostMilli: 0 },
        { by: 'wolf', to: 'avatar-0', effect: 'bleeding', lostMilli: 4000 },
      ],
    }),
  );

  expect(hits).toStrictEqual([
    {
      id: '0_0:0:0 1000 0',
      stageID: '0_0:0:0',
      atMs: 1000,
      to: 'wolf',
      effect: null,
      lostMilli: 12_000,
      lane: 0,
    },
    {
      id: '0_0:0:0 1000 2',
      stageID: '0_0:0:0',
      atMs: 1000,
      to: 'avatar-0',
      effect: 'bleeding',
      lostMilli: 4000,
      lane: 0,
    },
  ]);
});

test('it keeps a hit while its number floats, and puts the next one beside it', () => {
  const first = {
    id: 'first',
    stageID: '0_0:0:0',
    atMs: 1000,
    to: 'wolf',
    effect: null,
    lostMilli: 9000,
    lane: 1,
  };

  const hits = updateHits(
    [first],
    buildMockFrame({
      frame: { atMs: 1899 },
      hits: [{ by: 'avatar-0', to: 'wolf', effect: null, lostMilli: 8000 }],
    }),
  );

  expect(hits).toStrictEqual([
    first,
    {
      id: '0_0:0:0 1899 0',
      stageID: '0_0:0:0',
      atMs: 1899,
      to: 'wolf',
      effect: null,
      lostMilli: 8000,
      lane: 2,
    },
  ]);
});

test.each([
  ['once its number is gone', { frame: { atMs: 1900 } }],
  ['when the next fight begins', { stageID: '0_0:0:1', frame: { atMs: 1000 } }],
  ['when a fight of the same name begins again', { frame: { atMs: 50 } }],
])('it drops a hit %s', (_when, frame) => {
  const hits = updateHits(
    [
      {
        id: 'old',
        stageID: '0_0:0:0',
        atMs: 1000,
        to: 'wolf',
        effect: null,
        lostMilli: 9000,
        lane: 0,
      },
    ],
    buildMockFrame(frame),
  );

  expect(hits).toStrictEqual([]);
});
