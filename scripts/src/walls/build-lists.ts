import { format } from 'oxfmt';
import { getEffectPackage } from './get-effect-package';
import type { FeatureFolder } from './types';

interface Lists {
  features: Array<FeatureFolder>;
  screens: Array<string>;
  retired: Array<string>;
  faucets: Record<string, unknown>;
}

export const statListPath = 'modules/simulation/stats/src/names.generated.ts';
export const effectListPath = 'modules/simulation/rules/src/effects.generated.ts';

export function buildLists(data: Lists) {
  const solo = data.features.filter((folder) => folder.area === 'solo');
  const online = data.features.filter((folder) => folder.area === 'online');
  const effects = data.features.filter((folder) => folder.area === 'simulation');
  const soloLine = `export const soloFeatures = [${calls(solo).join(', ')}] as const`;
  const all = [...solo, ...online];

  const features = (folders: Array<FeatureFolder>) =>
    [
      folders.length > 0 ? "import { listFeature } from '@vers/feature'" : '',
      imports(folders),
      folders.length > 0 ? `\n${soloLine}` : soloLine,
    ]
      .filter(Boolean)
      .join('\n');

  const faucets = JSON.stringify(data.faucets).replaceAll(
    /(?<="amount":-?)\d{5,}(?=[},])/gu,
    (digits) => digits.replaceAll(/\B(?=(?:\d{3})+$)/gu, '_'),
  );

  const limits = `export const faucets = ${faucets} as const\nexport const retired = ${JSON.stringify(data.retired)} as const\n`;
  const stats = effects.flatMap((folder) => folder.stats);
  const figures = ['fight/kills', 'play/xp', ...data.features.flatMap((folder) => folder.figures)];

  return {
    [effectListPath]: buildEffectList(effects.map((folder) => folder.name)),
    'services/features/src/features.generated.ts': `${features(all)}\nexport const features = [${[
      '...soloFeatures',
      ...calls(online),
    ].join(', ')}] as const\n`,
    'modules/solo/feature/src/registration/retired.generated.ts': `export const retired = ${JSON.stringify(data.retired)} as const\n`,
    'apps/offline/src/features.generated.ts': `${features(solo)}\n`,
    'apps/offline/src/faucets.generated.ts': limits,
    'services/game/src/faucets.generated.ts': limits,
    [statListPath]: buildStatList(stats),
    'modules/simulation/stats/src/stat-names.generated.ts': `export const statNames = ${JSON.stringify(listStats(stats))} as const\n`,
    'libs/report/src/names.generated.ts': `export type FigureName = ${figures
      .toSorted()
      .map((name) => JSON.stringify(name))
      .join(' | ')}\n`,
    'apps/web/src/shared/screens.generated.ts': `${data.screens
      .map((name) => `import { screen as ${toName(name)} } from '../features/${name}'\n`)
      .join(
        '',
      )}\nexport { ScreenProvider } from './use-feature'\nexport const screens = {${data.screens
      .map((name) => (name === toName(name) ? name : `${JSON.stringify(name)}: ${toName(name)}`))
      .join(', ')}} as const\n`,
  };
}

function calls(folders: Array<FeatureFolder>) {
  return folders.map((folder) => `listFeature('${folder.name}', ${getFactory(folder.name)})`);
}

function imports(folders: ReadonlyArray<Pick<FeatureFolder, 'name'>>) {
  return folders
    .map((folder) => buildFactoryImport(folder.name, `@vers/${folder.name}`))
    .join('\n');
}

function buildFactoryImport(name: string, source: string) {
  return `import { ${getFactory(name)} } from '${source}'`;
}

function listStats(stats: ReadonlyArray<string>) {
  return ['fight/damage', 'fight/life', ...stats].toSorted();
}

export function getFactory(name: string) {
  const key = toName(name);

  return `create${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

function toName(name: string) {
  return name.replaceAll(/-(?<letter>[a-z])/gu, (_, letter: string) => letter.toUpperCase());
}

export function buildStatList(stats: ReadonlyArray<string>) {
  return `export type StatName = ${listStats(stats)
    .map((name) => JSON.stringify(name))
    .join(' | ')}\n`;
}

export function buildEffectList(names: ReadonlyArray<string>) {
  const lines = names.map((name) => buildFactoryImport(name, getEffectPackage(name)));

  return `${lines.join('\n')}\n\nexport function createEffects() { return [${names.map((name) => `${getFactory(name)}()`).join(', ')}]; }\n`;
}

export async function readFormattedList(path: string, source: string) {
  const formatted = await format(path, source, { singleQuote: true, printWidth: 100 });

  if (formatted.errors.length > 0) {
    throw new Error(`check 1: invalid generated list ${path}`);
  }

  return formatted.code;
}
