import type { Build } from '@vers/fight';
import type { WornFact } from '@vers/play/content-check';

export interface FightBuild {
  readonly level: number;
  readonly intoLevelPercent: number;
  readonly worn: ReadonlyArray<WornFact>;
  readonly lines: Build['lines'];
  readonly skills?: Build['skills'] | undefined;
}
