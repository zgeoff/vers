import { basename, dirname } from 'node:path';
import { match } from 'ts-pattern';
import { z } from 'zod';
import { getEffectPackage } from './get-effect-package';
import type { FeatureFolder } from './types';

interface Tree {
  readonly features: ReadonlyArray<FeatureFolder>;
  readonly paths: ReadonlyArray<string>;
  readonly manifests: ReadonlyMap<string, string>;

  // the manifests that bun run walls --write keeps
  readonly registrations: ReadonlyArray<string>;
}

interface Removal {
  readonly removed: ReadonlyArray<FeatureFolder>;
  readonly folders: ReadonlyArray<string>;
  readonly packages: ReadonlyArray<string>;

  // a dependency on what goes, in a package that stays
  readonly links: ReadonlyArray<string>;
}

const section = z.record(z.string(), z.string()).default({});

const manifest = z.object({
  name: z.string().default(''),
  dependencies: section,
  devDependencies: section,
  peerDependencies: section,
  optionalDependencies: section,
});

// Takes what goes together, each as `shop`, `bleeding`, `effect-bleeding` or a folder such as
// `modules/shop`. Returns null when one of them is no feature or effect, or could be either.
export function collectRemoval(asked: ReadonlyArray<string>, tree: Tree): Removal | null {
  const targets = asked.flatMap((name) => findTarget(name, tree.features) ?? []);

  if (targets.length === 0 || targets.length < asked.length) {
    return null;
  }

  const leaves = targets.map((target) => getLeaf(target));

  const removed = tree.features.filter(
    (feature) =>
      targets.includes(feature) ||
      (feature.kind !== 'effect' && leaves.some((leaf) => isJoined(getLeaf(feature), leaf))),
  );

  const doomed = new Set(
    removed.flatMap((feature) =>
      match(feature.kind)
        .with('effect', () => [
          `modules/${getLeaf(feature)}/`,
          `testing/device-suite/e2e/${getLeaf(feature)}/`,
        ])
        .with('online', 'solo', () => [
          `modules/${feature.name}/`,
          `libs/${feature.name}-contract/`,
          `modules/game-client/src/${feature.name}/`,
          `testing/device-suite/e2e/${feature.name}/`,
        ])
        .exhaustive(),
    ),
  );

  for (const path of tree.paths) {
    const [area, name] = path.split('/');

    if (area === 'testing' && name !== undefined) {
      const suite = name.replace(/-suite$/u, '');

      if (
        removed.some((feature) => name === `${getLeaf(feature)}-suite`) ||
        leaves.some((leaf) => isJoined(suite, leaf))
      ) {
        doomed.add(`testing/${name}/`);
      }
    }
  }

  for (const [path, source] of tree.manifests) {
    const name = basename(dirname(path));

    if (
      dirname(dirname(path)) === 'adapters' &&
      removed.some(
        (feature) =>
          feature.kind !== 'effect' &&
          name.startsWith(`${feature.name}-`) &&
          listDependencies(source).includes(`@vers/${feature.name}`),
      )
    ) {
      doomed.add(`${dirname(path)}/`);
    }
  }

  const isDoomed = (path: string) => [...doomed].some((folder) => path.startsWith(folder));

  const packages = [...tree.manifests].flatMap(([path, source]) =>
    isDoomed(path) ? [manifest.parse(JSON.parse(source)).name] : [],
  );

  const links = [...tree.manifests].flatMap(([path, source]) =>
    isDoomed(path)
      ? []
      : listDependencies(source, tree.registrations.includes(path))
          .filter((name) => packages.includes(name))
          .map((name) => `${path} depends on ${name}`),
  );

  return {
    removed,
    folders: [...doomed].filter((folder) => tree.paths.some((path) => path.startsWith(folder))),
    packages,
    links,
  };
}

function findTarget(asked: string, features: ReadonlyArray<FeatureFolder>): FeatureFolder | null {
  const sought = asked.replace(/^modules\//u, '').replace(/\/$/u, '');
  const folders = features.filter((feature) => getLeaf(feature) === sought);

  // a folder is never ambiguous, where a bare name can be a feature's and an effect's
  const named = asked.startsWith('modules/')
    ? []
    : features.filter((feature) => feature.name === sought);

  const [target, second] = new Set([...folders, ...named]);

  return target && !second ? target : null;
}

function getLeaf(feature: FeatureFolder) {
  return match(feature.kind)
    .with('effect', () => basename(getEffectPackage(feature.name)))
    .with('online', 'solo', () => feature.name)
    .exhaustive();
}

function isJoined(name: string, target: string) {
  return name.includes('-and-') && name.split('-and-').includes(target);
}

// `bun run walls --write` keeps the `workspace:*` entries in the `dependencies` of a registration,
// and nothing else.
function listDependencies(source: string, isRegistration = false) {
  const pkg = manifest.parse(JSON.parse(source));

  const dependencies = Object.entries(pkg.dependencies).filter(
    ([, version]) => !isRegistration || version !== 'workspace:*',
  );

  return Object.keys({
    ...Object.fromEntries(dependencies),
    ...pkg.devDependencies,
    ...pkg.peerDependencies,
    ...pkg.optionalDependencies,
  });
}
