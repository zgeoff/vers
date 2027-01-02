// what an operator's tool reads of the play that is settled. Nothing in the game reads it
export interface Fights {
  readonly list: (input: FightsAfter) => Promise<FightPage>;
}

export interface FightsAfter {
  // null for the first page
  readonly afterID: string | null;
}

export interface FightPage {
  readonly fights: ReadonlyArray<SettledFight>;
  readonly nextID: string | null;
}

export interface SettledFight {
  // the entry that opened it
  readonly entryID: string;
  readonly avatarID: string;

  // replaced when another start took its place
  readonly end: 'ended' | 'left' | 'replaced';
}
