// a stat in the words that the sheet shows
export interface StatRow {
  readonly label: string;
  readonly next: string;

  // null while no fight runs
  readonly running: string | null;
}
