import type { Rules } from '@vers/rules';
import { match } from 'ts-pattern';
import type { ScreenFeed, ShownStage } from '../types';

type Stage = ReturnType<Rules['createStage']>;

type StageOptions = NonNullable<Parameters<Rules['createStage']>[1]>;

export type StageMoment = Parameters<NonNullable<StageOptions['onMoment']>>[0];

export interface PlayedStage {
  readonly avatarID: string;
  readonly openEntryID: string;
  readonly stageID: string;
  readonly activityID: string;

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
        moment.atUs > afterUs ? buildHits(moment) : [],
      );

      last = { openEntryID: played.openEntryID, atMs: frame.atMs };

      const outcome = played.fight.readOutcome();

      screens.publishFrame(played.avatarID, {
        stageID: played.stageID,
        activityID: played.activityID,
        frame,
        end: outcome.end,
        cause: outcome.cause,
        closeID: played.closeID,
        hits,
      });
    },
  };
}

// What took life in this moment of the fight, if anything did. The hit of a skill has no effect.
function buildHits(moment: StageMoment): ShownStage['hits'] {
  return match(moment)
    .with({ kind: 'hit-finished' }, (landed) => [
      {
        by: landed.hit.by,
        to: landed.hit.to,
        effect: null,
        lostMilli: landed.lost.lostMilli,
      },
    ])
    .with({ kind: 'hurt' }, (hurt) => [
      { by: hurt.by, to: hurt.to, effect: hurt.effect, lostMilli: hurt.lost.lostMilli },
    ])
    .with({ kind: 'died' }, { kind: 'enemies-arrived' }, { kind: 'skill-used' }, () => [])
    .exhaustive();
}
