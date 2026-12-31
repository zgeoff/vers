import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import invariant from 'tiny-invariant';
import { z } from 'zod';

const rule = z.looseObject({ name: z.string() });
const rules = z.array(rule);
const globs = z.array(z.string());

// a new kind of rule fails here, until the names below include it
const zonesSchema = z.strictObject({
  workspaces: globs,
  zones: z.record(z.string(), globs),
  edges: rules,
  modules: rules,
  unzoned: rules,
  unresolved: rules,
});

const setting = z.tuple([z.literal('error'), zonesSchema]);
const settings = z.object({ 'zgeoff/import-zones': setting });
const override = z.looseObject({ rules: z.record(z.string(), z.unknown()).default({}) });

const configSchema = z.object({
  rules: settings,
  overrides: z.array(override),
  ignorePatterns: globs,
});

export function readImportZones() {
  const path = join(resolve(import.meta.dir, '../../..'), '.oxlintrc.json');
  const config = configSchema.parse(Bun.JSONC.parse(readFileSync(path, 'utf8')));

  invariant(
    config.overrides.every((entry) => !Object.hasOwn(entry.rules, 'zgeoff/import-zones')),
    'the import rules hold for every file, so no override may change them',
  );

  const [, zones] = config.rules['zgeoff/import-zones'];
  const named = [...zones.edges, ...zones.modules, ...zones.unzoned, ...zones.unresolved];

  return {
    zones,
    names: named.map((entry) => entry.name),
    ignorePatterns: config.ignorePatterns,
  };
}
