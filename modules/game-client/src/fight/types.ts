export interface FightHit {
  readonly id: string;
  readonly amount: number;

  // its place beside the other hits on the unit
  readonly lane: number;
}

export interface FightUnit {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly life: number;
  readonly maxLife: number;
  readonly isAlive: boolean;
  readonly attackSpeed: number;
  readonly lastAttackTime: number;

  // the ones whose numbers still float
  readonly hits: ReadonlyArray<FightHit>;
}
