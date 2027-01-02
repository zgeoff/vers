import { expect, test } from 'bun:test';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../test-utils/build-mock-fighting-avatar';
import { pickCurrentRun } from './pick-current-run';

test('it is the stage that is open', () => {
  expect(pickCurrentRun(buildMockFightingAvatar())).toStrictEqual({
    nodeID: '0_0',
    activityID: 'map-fight',
    stageID: '0_0:0:0',
    waitsAfter: null,
  });
});

test.each([
  ['wait', 2],
  ['go-on', null],
] as const)(
  'it is the run at a break, where a plan to %s waits after %p',
  (atBreak, waitsAfter) => {
    const avatar = buildMockAvatar({
      play: {
        core: { openStage: null, runBreak: { activityID: 'arena', nodeID: '1_0', nextStage: 2 } },
        plan: {
          number: 1,
          afterDefeat: 'stop',
          atBreak,
          repeats: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
        },
      },
    });

    expect(pickCurrentRun(avatar)).toStrictEqual({
      nodeID: '1_0',
      activityID: 'arena',
      stageID: null,
      waitsAfter,
    });
  },
);

test('it is the run that repeats between two runs', () => {
  expect(pickCurrentRun(buildMockFightingAvatar({ openStage: null }))).toStrictEqual({
    nodeID: '0_0',
    activityID: 'map-fight',
    stageID: null,
    waitsAfter: null,
  });
});

test.each([[null], [{ openStage: null, runBreak: null }]])(
  'it is nothing for an avatar that stands still with %p saved',
  (core) => {
    expect(pickCurrentRun(buildMockAvatar({ play: { core } }))).toBeNull();
  },
);
