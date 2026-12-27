import type { StatName } from './names.generated';

export interface StatLine {
  readonly stat: StatName;
  readonly amount: number;
}

export type NameIn<Folder extends string> = `${Folder}/${string}`;
