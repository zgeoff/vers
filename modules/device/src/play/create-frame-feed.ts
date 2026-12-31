import type { Rules } from '@vers/rules';
import type { ScreenFeed } from '../types';

type Stage = ReturnType<Rules['createStage']>;

type StageOptions = NonNullable<Parameters<Rules['createStage']>[1]>;

export type StageMoment = Parameters<NonNullable<StageOptions['onMoment']>>[0];

export interface PlayedStage {
  readonly avatarID: string;
  readonly openEntryID: string;
  readonly stageID: string;

  // the entry that closed it, null while it goes on
  readonly closeID: string | null;
  readonly fight: Pick<Stage, 'readOutcome' | 'readSnapshot'>;

  // from the start of the fight, because every turn plays it from there
  readonly moments: ReadonlyArray<StageMoment>;
}

export type FrameFeed = ReturnType<typeof createFrameFeed>;

// a number for a hit that is older than this would float over a different moment of the fight
const HIT_AGE_MS = 1000;

export function createFrameFeed(screens: Pick<ScreenFeed, 'publishFrame'>) {
  let last: { readonly openEntryID: string; readonly atMs: number } | undefined;

  return {
    publish: (played: PlayedStage) => {
      const frame = played.fight.readSnapshot();
      const lastMs = last?.openEntryID === played.openEntryID ? last.atMs : -1;
      const afterUs = Math.max(lastMs, frame.atMs - HIT_AGE_MS) * 1000;

      const hits = played.moments.flatMap((moment) =>
        moment.kind === 'hit-finished' && moment.atUs > afterUs
          ? [{ by: moment.hit.by, to: moment.hit.to, lostMilli: moment.lost.lostMilli }]
          : [],
      );

      last = { openEntryID: played.openEntryID, atMs: frame.atMs };

      const end = played.fight.readOutcome().end;

      screens.publishFrame(played.avatarID, {
        stageID: played.stageID,
        frame,
        end,
        closeID: played.closeID,
        hits,
      });
    },
  };
}
