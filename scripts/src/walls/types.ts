import type { ExampleFight, FightEffect } from '@vers/fight';
import type { Type } from 'typescript/unstable/async';

export interface PublicType {
  readonly path: string;
  readonly type: Type;
}

export type PublicNames = Readonly<Record<string, ReadonlyArray<string>>>;

export interface FeatureFolder {
  readonly name: string;
  readonly kind: 'effect' | 'online' | 'solo';
  readonly exports: number;
  readonly figures: Array<string>;
  readonly stats: Array<string>;
}

export interface Inventory {
  features: Array<FeatureFolder>;
  listedNames: PublicNames;
  names: PublicNames;
  inputs: Array<string>;
  tables: Array<string>;
  workshopNames: Array<string>;
  toyNames: Array<ToyName>;
  slotNames: Array<string>;
}

// a file that names a feature or an effect that isn't its own
export interface ToyName {
  readonly path: string;
  readonly name: string;
}

export interface Fault {
  check: number;
  message: string;
}

// runs Bun in a copy of the repo, and answers its exit code
export type RunInCopy = (
  command: Array<string>,
  env?: Readonly<Record<string, string>>,
) => Promise<number>;

export type CopyCheck = (copy: string, run: RunInCopy) => Array<Fault> | Promise<Array<Fault>>;

export interface EffectExamples {
  readonly effect: FightEffect;
  readonly examples: ReadonlyArray<ExampleFight>;
}

// how many times each name has lost its feature
export type Removals = Readonly<Record<string, number>>;
