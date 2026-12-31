import type { Build } from '@vers/fight';

export interface Issue {
  readonly path: ReadonlyArray<number | string>;
  readonly message: string;
}

export interface FightBuild {
  readonly level: number;
  readonly intoLevelPercent: number;
  readonly lines: Build['lines'];
  readonly skills?: Build['skills'] | undefined;
}
