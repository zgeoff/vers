import type { ActivityData } from '@vers/contract-activity';

export function pickChainTipID(
  rows: ReadonlyArray<ActivityData>,
  fromID: null | string,
): null | string {
  const followed = new Set<string>();

  let tipID = fromID;
  let successor = pickLatestSuccessor(rows, tipID, followed);

  while (successor !== undefined) {
    followed.add(successor.id);

    tipID = successor.id;
    successor = pickLatestSuccessor(rows, tipID, followed);
  }

  return tipID;
}

function pickLatestSuccessor(
  rows: ReadonlyArray<ActivityData>,
  predecessorID: null | string,
  followed: ReadonlySet<string>,
): ActivityData | undefined {
  let latest: ActivityData | undefined;

  for (const row of rows) {
    if (
      row.predecessorActivityID === predecessorID &&
      !followed.has(row.id) &&
      (latest === undefined || row.createdAt.getTime() > latest.createdAt.getTime())
    ) {
      latest = row;
    }
  }

  return latest;
}
