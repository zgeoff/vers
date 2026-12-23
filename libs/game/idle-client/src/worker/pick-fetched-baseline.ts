import type { ActivityData } from '@vers/contract-activity';
import type { ResyncResult } from '../resync/types';

interface FetchedBaseline {
  readonly activity: ActivityData;
  readonly xp: number;
}

export function pickFetchedBaseline(result: Readonly<ResyncResult>): FetchedBaseline | null {
  const report = result.report;

  if (report !== undefined) {
    if (report.reason === 'displaced' || report.reason === 'avatar-switched') {
      return null;
    }

    // a gap that minted continuations leaves the final mint as the latest row, and its snapshot
    // is the server's fold at that mint with nothing appended past it
    if (report.attempts > 0) {
      return { activity: report.activity, xp: report.activity.buildSnapshot.xp };
    }
  }

  if (result.progress === null) {
    return null;
  }

  return { activity: result.progress.activity, xp: result.progress.optimisticBuild.xp };
}
