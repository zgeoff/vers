import { format } from 'oxfmt';
import { getEffectPackage } from './get-effect-package';
import type { FeatureFolder, Removals } from './types';

interface Lists {
  features: Array<FeatureFolder>;
  screens: Array<string>;
  removals: Removals;
  faucets: Record<string, unknown>;
}

const statListPath = 'modules/stats/src/names.generated.ts';

export const removalsPath = 'modules/feature/src/registration/removals.generated.ts';
const effectListPath = 'modules/rules/src/effects.generated.ts';
const soloNamesPath = 'modules/rules/src/features.generated.ts';

export function buildLists(data: Lists) {
  const solo = data.features.filter((folder) => folder.kind === 'solo');
  const online = data.features.filter((folder) => folder.kind === 'online');
  const effects = data.features.filter((folder) => folder.kind === 'effect');
  const soloLine = `export const soloFeatures = [${calls(solo).join(', ')}] as const`;
  const all = [...solo, ...online];

  const features = (folders: Array<FeatureFolder>) =>
    [buildImports(folders), folders.length > 0 ? `\n${soloLine}` : soloLine]
      .filter(Boolean)
      .join('\n');

  const faucets = JSON.stringify(data.faucets).replaceAll(
    /(?<="amount":-?)\d{5,}(?=[},])/gu,
    (digits) => digits.replaceAll(/\B(?=(?:\d{3})+$)/gu, '_'),
  );

  const live = new Set(all.map((folder) => folder.name));

  const retired = Object.keys(data.removals).filter((name) => !live.has(name));
  const limits = `export const faucets = ${faucets} as const\nexport const retired = ${JSON.stringify(retired)} as const\n`;
  const stats = effects.flatMap((folder) => folder.stats);
  const figures = ['fight/kills', 'play/xp', ...data.features.flatMap((folder) => folder.figures)];

  return {
    [effectListPath]: buildEffectList(effects.map((folder) => folder.name)),
    [soloNamesPath]: `export const soloFeatureNames = ${JSON.stringify(solo.map((folder) => folder.name))} as const\n`,
    'services/features/src/features.generated.ts': `${features(all)}\nexport const features = [${[
      '...soloFeatures',
      ...calls(online),
    ].join(', ')}] as const\n`,
    [removalsPath]: `export const removals = ${JSON.stringify(data.removals)} as const\n`,
    'modules/local-game/src/features.generated.ts': `${features(solo)}\n`,
    'modules/local-game/src/faucets.generated.ts': limits,
    'services/game/src/faucets.generated.ts': limits,
    [statListPath]: buildStatList(stats),
    'modules/stats/src/stat-names.generated.ts': `export const statNames = ${JSON.stringify(listStats(stats))} as const\n`,
    'libs/report/src/names.generated.ts': `export type FigureName = ${figures
      .toSorted()
      .map((name) => JSON.stringify(name))
      .join(' | ')}\n`,
    'modules/game-client/src/screens.generated.ts': `${data.screens
      .map((name) => `import { screen as ${toName(name)} } from './${name}'\n`)
      .join('')}\nexport const screens = {${data.screens
      .map((name) => (name === toName(name) ? name : `${JSON.stringify(name)}: ${toName(name)}`))
      .join(', ')}} as const\nexport const onlineScreens = ${JSON.stringify(
      data.screens.filter((name) => online.some((folder) => folder.name === name)),
    )} as const\n`,
  };
}

function calls(folders: Array<FeatureFolder>) {
  return folders.map((folder) => {
    const list = folder.kind === 'online' ? 'listOnlineFeature' : 'listFeature';

    return `${list}('${folder.name}', ${getFactory(folder.name)})`;
  });
}

// in the order that the repo's format check wants
function buildImports(folders: ReadonlyArray<FeatureFolder>) {
  const kit = [
    ...(folders.some((folder) => folder.kind === 'solo') ? ['listFeature'] : []),
    ...(folders.some((folder) => folder.kind === 'online') ? ['listOnlineFeature'] : []),
  ];

  const lines = new Map(
    folders.map((folder) => [folder.name, buildFactoryImport(folder.name, `@vers/${folder.name}`)]),
  );

  if (kit.length > 0) {
    lines.set('feature', `import { ${kit.join(', ')} } from '@vers/feature'`);
  }

  return [...lines.keys()]
    .toSorted()
    .map((name) => lines.get(name))
    .join('\n');
}

function buildFactoryImport(name: string, source: string) {
  return `import { ${getFactory(name)} } from '${source}'`;
}

function buildEffectList(names: ReadonlyArray<string>) {
  const lines = names.map((name) => buildFactoryImport(name, getEffectPackage(name)));

  return `${lines.join('\n')}\n\nexport function createEffects() { return [${names.map((name) => `${getFactory(name)}()`).join(', ')}]; }\n`;
}

function buildStatList(stats: ReadonlyArray<string>) {
  return `export type StatName = ${listStats(stats)
    .map((name) => JSON.stringify(name))
    .join(' | ')}\n`;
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

export async function readFormattedList(path: string, source: string) {
  const formatted = await format(path, source, { singleQuote: true, printWidth: 100 });

  if (formatted.errors.length > 0) {
    throw new Error(`check 1: invalid generated list ${path}`);
  }

  // the repo's format check wants a blank line on each side of a list that takes several lines
  return formatted.code
    .replaceAll(/^(?<last>[\])}].*;\n)(?=export )/gmu, '$<last>\n')
    .replaceAll(/^(?<line>.*;\n)(?=export .*[[{(]$)/gmu, '$<line>\n');
}
