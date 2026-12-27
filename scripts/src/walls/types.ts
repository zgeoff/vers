import type { ExampleFight, FightEffect } from '@vers/fight';
import type { Checker, Type } from 'typescript/unstable/async';

export interface Surface {
  readonly checker: Checker;
  readonly names: Map<number, string>;
  readonly lines: Record<string, string>;
}

export interface PublicType {
  readonly path: string;
  readonly type: Type;
  readonly generated: boolean;
  readonly contract: boolean;
}

export interface FeatureFolder {
  readonly name: string;
  readonly area: string;
  readonly exports: number;
  readonly figures: Array<string>;
  readonly stats: Array<string>;
}

export interface Inventory {
  expected: Record<string, string>;
  actual: Record<string, string>;
  features: Array<FeatureFolder>;
  retired: Array<string>;
  screens: Array<string>;
  groups: Array<string>;
  dependencies: Array<string>;
  outside: Array<string>;
  missing: Array<string>;
  types: Record<string, string>;
  recorded: Record<string, string>;
  inputs: Array<string>;
  tables: Array<string>;
  offline: Array<string>;
  adapters: Array<string>;
}

export interface Fault {
  check: number;
  message: string;
}

export type CoreChange =
  | { kind: 'not-core' }
  | { kind: 'core'; lines: ReadonlyArray<CoreLine>; newFeatureFiles: ReadonlyArray<string> };

export interface CoreLine {
  path: string;
  was: string | null;
  is: string | null;
  asks: 'overseer' | 'owner';
}

export interface EffectExamples {
  readonly effect: FightEffect;
  readonly examples: ReadonlyArray<ExampleFight>;
}

export interface EffectRegistration {
  readonly names: ReadonlyArray<string>;
  readonly manifest: string;
}
