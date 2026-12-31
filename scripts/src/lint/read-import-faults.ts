import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';

const repo = resolve(import.meta.dir, '../../..');
const diagnostic = z.object({ filename: z.string(), message: z.string() });
const report = z.object({ diagnostics: z.array(diagnostic) });

// Lints the files under the repo's own import rules, in a folder that holds only the repo's
// manifests, and lists the rules that refuse each file.
export function readImportFaults(
  directory: string,
  files: Readonly<Record<string, string>>,
): Record<string, Array<string>> {
  const write = (path: string, content: string) => {
    const file = join(directory, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  const zones = readZones();

  for (const folder of ['.', ...zones.workspaces]) {
    for (const path of new Bun.Glob(`${folder}/package.json`).scanSync(repo)) {
      write(path, readFileSync(join(repo, path), 'utf8'));
    }
  }

  const config = {
    categories: { correctness: 'off' },
    jsPlugins: [Bun.resolveSync('@zgeoff/oxlint-config/plugin', repo)],
    rules: { 'zgeoff/import-zones': ['error', zones] },
  };

  write('.oxlintrc.json', JSON.stringify(config));

  for (const [path, source] of Object.entries(files)) {
    write(path, source);
  }

  const child = Bun.spawnSync([join(repo, 'node_modules/.bin/oxlint'), '-f', 'json'], {
    cwd: directory,
  });

  const output: unknown = JSON.parse(child.stdout.toString());
  const names = readImportRules();
  const faults: Record<string, Array<string>> = {};

  for (const path of Object.keys(files)) {
    faults[path] = [];
  }

  for (const fault of report.parse(output).diagnostics) {
    const rule = names.find((name) => fault.message.startsWith(`${name}:`)) ?? fault.message;

    faults[fault.filename] = [...(faults[fault.filename] ?? []), rule].toSorted();
  }

  return faults;
}

export function readImportRules(): Array<string> {
  const zones = readZones();
  const rules = [...zones.edges, ...zones.modules, ...zones.unzoned, ...zones.unresolved];

  return rules.map((rule) => rule.name);
}

const rule = z.looseObject({ name: z.string() });
const rules = z.array(rule);

const zonesSchema = z.looseObject({
  workspaces: z.array(z.string()),
  edges: rules,
  modules: rules,
  unzoned: rules,
  unresolved: rules,
});

const setting = z.tuple([z.literal('error'), zonesSchema]);
const settings = z.object({ 'zgeoff/import-zones': setting });
const configSchema = z.object({ rules: settings });

function readZones() {
  const text = readFileSync(join(repo, '.oxlintrc.json'), 'utf8');

  return configSchema.parse(Bun.JSONC.parse(text)).rules['zgeoff/import-zones'][1];
}
