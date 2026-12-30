import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { ExampleFight } from '@vers/fight';
import { z } from 'zod';
import { getFactory } from './build-lists';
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
    const name = pickEffectName(path) ?? basename(path);
    const area = path.split('/')[1] ?? '';

    const source: unknown = await import(resolve(path, 'src/index.ts'));

    const module = z.record(z.string(), z.unknown()).parse(source);
    const factory = module[getFactory(name)];

    if (factory === undefined) {
      throw new Error(`check 1: export ${getFactory(name)} from ${path}/src/index.ts`);
    }

    const value: unknown =
      area === 'simulation' ? effectFactory.parse(factory)() : createFeature(factory);

    const parsed = metadata.parse(value);

    if (parsed.id !== name) {
      throw new Error(`check 1: match the folder ${name}`);
    }

    if (area === 'simulation') {
      const file = resolve(path, 'src/examples.ts');
      const sourceExamples: unknown = existsSync(file) ? await import(file) : null;

      const examples =
        sourceExamples === null ? [] : examplesFactory.parse(sourceExamples).examples();

      effects.push({ effect: metadata.loose().parse(value), examples });
    }

    if (area !== 'simulation') {
      faucets[name] = parsed.faucetPerDay;
    }

    result.push({
      name,
      area,
      exports: Object.keys(module).length,
      figures: parsed.figures,
      stats: parsed.stats,
    });
  }

  return { features: result, faucets, effects };
}

const factorySchema = z.function().input([z.unknown()]).output(z.unknown());

function createFeature(factory: unknown): unknown {
  return typeof factory === 'function'
    ? factorySchema.parse(factory)({
        ledger: new Proxy({}, { get: refuseIO }),
        clock: { now: refuseIO },
      })
    : factory;
}

function refuseIO(): never {
  throw new Error('check 1: construct features without I/O');
}

export async function readPreviousFaucets() {
  const path = resolve('services/game/src/faucets.generated.ts');
  const data: unknown = existsSync(path) ? await import(path) : { faucets: {}, retired: [] };

  return z
    .object({ faucets: z.record(z.string(), z.unknown()), retired: z.array(z.string()) })
    .parse(data);
}

export async function readFeatureExamples(folder: string) {
  const file = resolve(folder, 'src/examples.ts');
  const source: unknown = existsSync(file) ? await import(file) : {};

  return z.object({ examples: z.unknown().optional() }).parse(source).examples;
}
