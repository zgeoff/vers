import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { ExampleFight } from '@vers/fight';
import { z } from 'zod';
import { getFactory, removalsPath } from './build-lists';
import { pickEffectName } from './pick-effect-name';
import type { EffectExamples, FeatureFolder } from './types';

const effectFactory = z.function().input([]).output(z.unknown());

const example = z.custom<ExampleFight>(
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'input' in value,
);

const examplesFactory = z.object({
  examples: z.function().input([]).output(z.array(example)),
});

const limit = z.object({ name: z.string(), amount: z.number() });

const metadata = z.object({
  id: z.string(),
  figures: z.array(z.string()).default([]),
  stats: z.array(z.string()).default([]),
  faucetPerDay: z.array(limit).default([]),
});

export async function readFeatures(folders: Array<string>) {
  const result: Array<FeatureFolder> = [];
  const effects: Array<EffectExamples> = [];
  const faucets: Record<string, unknown> = {};

  for (const path of folders) {
    const effectName = pickEffectName(path);
    const name = effectName ?? basename(path);
    const kind = effectName === null ? await readFeatureKind(path) : 'effect';

    const source: unknown = await import(resolve(path, 'src/index.ts'));

    const module = z.record(z.string(), z.unknown()).parse(source);
    const factory = module[getFactory(name)];

    if (factory === undefined) {
      throw new Error(
        `check 1: export ${getFactory(name)} from ${path}/src/index.ts, or list a module that is no feature under core in walls.json`,
      );
    }

    const value: unknown =
      kind === 'effect' ? effectFactory.parse(factory)() : createFeature(factory);

    const parsed = metadata.parse(value);

    if (parsed.id !== name) {
      throw new Error(`check 1: match the folder ${name}`);
    }

    if (kind === 'effect') {
      const file = resolve(path, 'src/examples.ts');
      const sourceExamples: unknown = existsSync(file) ? await import(file) : null;

      const examples =
        sourceExamples === null ? [] : examplesFactory.parse(sourceExamples).examples();

      effects.push({ effect: metadata.loose().parse(value), examples });
    }

    if (kind !== 'effect') {
      faucets[name] = parsed.faucetPerDay;
    }

    result.push({
      name,
      kind,
      exports: Object.keys(module).length,
      figures: parsed.figures,
      stats: parsed.stats,
    });
  }

  return { features: result, faucets, effects };
}

const featurePackage = z.object({ tags: z.array(z.string()).default([]) });

async function readFeatureKind(folder: string) {
  const source: unknown = await Bun.file(resolve(folder, 'package.json')).json();

  return featurePackage.parse(source).tags.includes('online') ? 'online' : 'solo';
}

const factorySchema = z.function().input([z.unknown()]).output(z.unknown());

function createFeature(factory: unknown): unknown {
  return typeof factory === 'function'
    ? factorySchema.parse(factory)({
        ledger: new Proxy({}, { get: refuseIO }),
        clock: { now: refuseIO },
        readItemContent: refuseIO,
        readAvatarID: refuseIO,
      })
    : factory;
}

function refuseIO(): never {
  throw new Error('check 1: construct features without I/O');
}

// What the last bun run walls --write listed: the features, and how often each name lost its own.
export async function readRegistered() {
  const faucets: unknown = await importOptional('services/game/src/faucets.generated.ts');
  const removals: unknown = await importOptional(removalsPath);

  return {
    names: Object.keys(registered.parse(faucets).faucets),
    removals: counted.parse(removals).removals,
  };
}

const registered = z.object({ faucets: z.record(z.string(), z.unknown()).default({}) });
const counted = z.object({ removals: z.record(z.string(), z.int().positive()).default({}) });

function importOptional(path: string): Promise<unknown> {
  const file = resolve(path);

  return existsSync(file) ? import(file) : Promise.resolve({});
}

export async function readFeatureExamples(folder: string) {
  const file = resolve(folder, 'src/examples.ts');
  const source: unknown = existsSync(file) ? await import(file) : {};

  return z.object({ examples: z.unknown().optional() }).parse(source).examples;
}
