import type { ActivityData } from '@vers/contract-activity';
import type { ResyncResult } from '../resync/types';

export function pickKeepActivityIDs(
  result: Readonly<ResyncResult>,
  waitingStarts: ReadonlyArray<Pick<ActivityData, 'id'>>,
  liveActivityID: string | undefined,
): Array<string> {
  return [
    ...new Set(
      [
        pickLatestActivityID(result),
        liveActivityID,
        ...waitingStarts.map((start) => start.id),
      ].filter((activityID) => activityID !== undefined),
    ),
  ];
}

function pickLatestActivityID(result: Readonly<ResyncResult>): string | undefined {
  if (result.report !== undefined) {
    return result.report.activity.id;
  }

  if (result.plan.kind === 'none') {
    return undefined;
  }

  if (result.plan.kind === 'active-elsewhere') {
    return result.plan.activityID;
  }

  return result.plan.context.activityID;
}
