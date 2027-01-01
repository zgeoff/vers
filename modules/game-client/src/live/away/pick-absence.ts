import type { ShownAvatar } from '@vers/device-contract';

export interface Absence {
  readonly absenceID: string;
  readonly closes: ShownAvatar['summary']['closes'];
  readonly skippedMs: number;

  // none when this device can't tell any more
  readonly levels: number;
}

// The first time away that the player hasn't been told of, once it is over. A later one waits its
// turn.
export function pickAbsence(summary: ShownAvatar['summary']): Absence | null {
  const last = summary.absence;
  const unseen = summary.closes.filter((close) => !close.seen && close.absenceID !== null);

  // a time away with no fight in it is told of when it skipped some
  const skippedID = last && last.skippedMs > 0 ? last.id : null;
  const absenceID = unseen[0]?.absenceID ?? skippedID;

  if (absenceID === null || (absenceID === last?.id && last.cutoffMs === null)) {
    return null;
  }

  return {
    absenceID,
    closes: unseen.filter((close) => close.absenceID === absenceID),
    skippedMs: absenceID === last?.id ? last.skippedMs : 0,
    levels: summary.levelUps.find((levelUp) => levelUp.absenceID === absenceID)?.count ?? 0,
  };
}
