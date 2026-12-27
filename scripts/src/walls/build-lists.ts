import type { FeatureFolder } from './types';

interface Lists {
  features: Array<FeatureFolder>;
  screens: Array<string>;
  retired: Array<string>;
  faucets: Record<string, unknown>;
}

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
      soloLine,
    ]
      .filter(Boolean)
      .join('\n');

  const limits = `export const faucets = ${JSON.stringify(
    data.faucets,
  )} as const\nexport const retired = ${JSON.stringify(data.retired)} as const\n`;

  const stats = ['fight/damage', 'fight/life', ...effects.flatMap((folder) => folder.stats)];
  const figures = ['fight/kills', ...data.features.flatMap((folder) => folder.figures)];

  return {
    'modules/simulation/rules/src/effects.generated.ts': `${effects
      .map((folder) => `import { ${toName(folder.name)} } from '@vers/${folder.name}'\n`)
      .join('')}export const effects = [${effects
      .map((folder) => toName(folder.name))
      .join(', ')}] as const\n`,
    'services/features/src/features.generated.ts': `${features(all)}\nexport const features = [${[
      '...soloFeatures',
      ...calls(online),
    ].join(', ')}] as const\n`,
    'apps/offline/src/features.generated.ts': `${features(solo)}\n`,
    'apps/offline/src/faucets.generated.ts': limits,
    'services/game/src/faucets.generated.ts': limits,
    'modules/simulation/stats/src/names.generated.ts': `export type StatName = ${stats
      .toSorted()
      .map((name) => JSON.stringify(name))
      .join(' | ')}\n`,
    'libs/report/src/names.generated.ts': `export type FigureName = ${figures
      .toSorted()
      .map((name) => JSON.stringify(name))
      .join(' | ')}\n`,
    'apps/web/src/shared/screens.generated.ts': `${data.screens
      .map((name) => `import { screen as ${toName(name)} } from '../features/${name}'\n`)
      .join('')}export const screens = {${data.screens
      .map((name) => `${JSON.stringify(name)}: ${toName(name)}`)
      .join(', ')}} as const\n`,
  };
}

function calls(folders: Array<FeatureFolder>) {
  return folders.map((folder) => `listFeature('${folder.name}', ${getFactory(folder.name)})`);
}

function getFactory(name: string) {
  const key = toName(name);

  return `create${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

function toName(name: string) {
  return name.replaceAll(/-(?<letter>[a-z])/gu, (_, letter: string) => letter.toUpperCase());
}

function imports(folders: Array<FeatureFolder>) {
  return folders
    .map((folder) => `import { ${getFactory(folder.name)} } from '@vers/${folder.name}'`)
    .join('\n');
}
