import type { ShownAvatar } from '@vers/device-contract';

export interface Absence {
  readonly closes: ShownAvatar['summary']['closes'];
  readonly skippedMs: number;
}

// The first time away that the player hasn't been told of, once it is over. A later one waits its
// turn.
export function pickAbsence(summary: ShownAvatar['summary']): Absence | null {
  const last = summary.absence;
  const unseen = summary.closes.filter((close) => !close.seen && close.absenceID !== null);
  const absenceID = unseen[0]?.absenceID ?? null;

  if (absenceID === null || (absenceID === last?.id && last.cutoffMs === null)) {
    return null;
  }

  return {
    closes: unseen.filter((close) => close.absenceID === absenceID),
    skippedMs: absenceID === last?.id ? last.skippedMs : 0,
  };
}
