import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { buildLists } from './build-lists';
import { collectRemoval } from './collect-removal';
import { countRemovals } from './count-removals';
import { listRegistrations } from './list-registrations';
import { readPaths } from './read-paths';
import { readRegistration } from './read-registration';
import type { Fault, FeatureFolder } from './types';

type Lists = Parameters<typeof buildLists>[0];

interface Plan {
  readonly kind: 'planned';
  readonly removed: ReadonlyArray<FeatureFolder>;
  readonly folders: ReadonlyArray<string>;

  // every file of the working copy, and the text of each one that named what goes
  readonly paths: ReadonlyArray<string>;
  readonly files: Readonly<Record<string, string>>;
}

interface Refusal {
  readonly kind: 'refused';
  readonly faults: Array<Fault>;
}

const named = z.object({ name: z.string().default('') });

// Reads what goes with a feature or an effect, and what the rest of the repo says without it.
export async function readRemoval(
  root: string,
  asked: string,
  data: Lists,
): Promise<Plan | Refusal> {
  const deleted = new Set(readPaths(root, ['--deleted']));

  const paths = [
    ...new Set(readPaths(root, ['--cached', '--others', '--exclude-per-directory=.gitignore'])),
  ].filter((path) => !deleted.has(path));

  const read = (path: string) =>
    paths.includes(path) ? readFileSync(join(root, path), 'utf8') : undefined;

  const manifests = new Map(
    paths
      .filter((path) => path === 'package.json' || path.endsWith('/package.json'))
      .map((path) => [path, read(path) ?? '']),
  );

  const registrations = Object.keys(listRegistrations({ ...data, packages: new Set() }));

  const removal = collectRemoval(asked, {
    features: data.features,
    paths,
    manifests,
    registrations,
  });

  if (removal === null) {
    return refuse([`Choose one registered feature or effect. ${asked || 'Nothing'} isn't one.`]);
  }

  if (removal.links.length > 0) {
    const messages = removal.links.map((link) => `${link}, which goes. Remove that link first.`);

    return refuse(messages);
  }

  const names = removal.removed
    .filter((feature) => feature.kind !== 'effect')
    .map((feature) => feature.name);

  const packages = [...manifests.values()].map((source) => named.parse(JSON.parse(source)).name);
  const kept = packages.filter((name) => name !== '' && !removal.packages.includes(name));

  const registration = await readRegistration(
    {
      features: data.features.filter((feature) => !removal.removed.includes(feature)),
      screens: data.screens.filter((name) => !names.includes(name)),
      faucets: Object.fromEntries(
        Object.entries(data.faucets).filter(([name]) => !names.includes(name)),
      ),
      removals: countRemovals(data.removals, names),
    },
    new Set(kept),
    read,
  );

  if (registration.faults.length > 0) {
    return { kind: 'refused', faults: registration.faults };
  }

  return {
    kind: 'planned',
    removed: removal.removed,
    folders: removal.folders,
    paths,
    files: registration.files,
  };
}

function refuse(messages: ReadonlyArray<string>): Refusal {
  return { kind: 'refused', faults: messages.map((message) => ({ check: 8, message })) };
}
