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
  retired: Array<string>;
  listedNames: PublicNames;
  names: PublicNames;
  inputs: Array<string>;
  tables: Array<string>;
  workshopNames: Array<string>;
}

export interface Fault {
  check: number;
  message: string;
}

export interface EffectExamples {
  readonly effect: FightEffect;
  readonly examples: ReadonlyArray<ExampleFight>;
}

export interface EffectRegistration {
  readonly names: ReadonlyArray<string>;
  readonly manifest: string;
}
