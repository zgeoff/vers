import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { ExampleFight } from '@vers/fight';
import { z } from 'zod';
import { getFactory } from './build-lists';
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

export async function readFeatures(folders: Array<string>, exportsByFeature: Map<string, number>) {
  const result: Array<FeatureFolder> = [];
  const effects: Array<EffectExamples> = [];
  const faucets: Record<string, unknown> = {};

  for (const path of folders) {
    const name = basename(path);
    const area = path.split('/')[1] ?? '';
    const count = exportsByFeature.get(path) ?? 0;
    const feature = { name, area, exports: count, figures: [], stats: [] };

    if (count !== 1) {
      result.push(feature);
      continue;
    }

    const source: unknown = await import(resolve(path, 'src/index.ts'));

    const module = z.record(z.string(), z.unknown()).parse(source);

    const value: unknown =
      area === 'simulation'
        ? effectFactory.parse(module[getFactory(name)])()
        : createFeature(module);

    const parsed = metadata.parse(value);

    if (parsed.id !== name) {
      throw new Error(`check 2: match the folder ${name}`);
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

    result.push({ ...feature, figures: parsed.figures, stats: parsed.stats });
  }

  return { features: result, faucets, effects };
}

const factorySchema = z.function().input([z.unknown()]).output(z.unknown());

function createFeature(module: Record<string, unknown>): unknown {
  const [factory] = Object.values(module);

  return typeof factory === 'function'
    ? factorySchema.parse(factory)({
        ledger: new Proxy({}, { get: refuseIO }),
        clock: { now: refuseIO },
      })
    : factory;
}

function refuseIO(): never {
  throw new Error('check 2: construct features without I/O');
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
