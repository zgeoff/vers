// an item or a counted thing, in the words that every screen shows
export interface ItemWords {
  readonly id: string;
  readonly name: string;

  // what it adds, one line each
  readonly lines: ReadonlyArray<{ readonly id: string; readonly text: string }>;
}
