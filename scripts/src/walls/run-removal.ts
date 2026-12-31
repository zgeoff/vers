import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { z } from 'zod';
import { buildLists, readFormattedList } from './build-lists';
import { readRemovalOptions } from './read-removal-options';
import type { Fault } from './types';

type Lists = Parameters<typeof buildLists>[0];

const registrations = new Set([
  'services/features/package.json',
  'modules/game-client/package.json',
  'apps/offline/package.json',
]);

const manifest = z.looseObject({
  name: z.string().optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
});

export async function runRemoval(
  root: string,
  folder: string,
  data: Lists,
  verify: (copy: string, run: (command: Array<string>) => Promise<number>) => void | Promise<void>,
): Promise<Array<Fault>> {
  const matches = data.features.filter(
    (feature) =>
      feature.kind !== 'effect' &&
      (folder === feature.name || folder === `modules/${feature.name}`),
  );

  const [target] = matches;

  if (!target || matches.length !== 1 || target.name === 'feature') {
    return [{ check: 8, message: 'Choose one registered feature folder.' }];
  }

  const removed = data.features.filter(
    (feature) =>
      feature.kind !== 'effect' &&
      (feature.name.split('-and-').includes(target.name) || feature.name === target.name),
  );

  const names = new Set(removed.map((feature) => feature.name));
  const deleted = new Set(readPaths(root, ['--deleted']));

  const paths = readPaths(root, ['--cached']).filter((path) => !deleted.has(path));

  const folders = removed.flatMap((feature) => [
    `modules/${feature.name}/`,
    `libs/${feature.name}-contract/`,
    `modules/game-client/src/${feature.name}/`,
  ]);

  for (const path of paths) {
    const [area, name] = path.split('/');

    if (
      area === 'testing' &&
      name !== undefined &&
      name.includes('-and-') &&
      name.split('-and-').includes(target.name)
    ) {
      folders.push(`testing/${name}/`);
    }
  }

  const packages = new Set(
    removed.flatMap((feature) => [`@vers/${feature.name}`, `@vers/${feature.name}-contract`]),
  );

  for (const path of paths.filter((entry) => /^adapters\/[^/]+\/package\.json$/u.test(entry))) {
    const adapter = basename(dirname(path));
    const source = readFileSync(join(root, path), 'utf8');
    const pkg = manifest.parse(JSON.parse(source));

    if (
      pkg.name === `@vers/${adapter}` &&
      removed.some(
        (feature) =>
          adapter.startsWith(`${feature.name}-`) &&
          pkg.dependencies?.[`@vers/${feature.name}`] === 'workspace:*',
      )
    ) {
      folders.push(`${dirname(path)}/`);
      packages.add(pkg.name);
    }
  }

  for (const path of paths) {
    if (
      (path !== 'package.json' && !path.endsWith('/package.json')) ||
      folders.some((prefix) => path.startsWith(prefix))
    ) {
      continue;
    }

    const source = readFileSync(join(root, path), 'utf8');
    const pkg = manifest.parse(JSON.parse(source));

    for (const section of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      const entries = z.record(z.string(), z.string()).optional().parse(pkg[section]);

      for (const key of packages) {
        if (
          entries?.[key] !== undefined &&
          !(section === 'dependencies' && registrations.has(path) && entries[key] === 'workspace:*')
        ) {
          return [{ check: 8, message: `Unrelated dependency on ${key} in ${path}` }];
        }
      }
    }
  }

  const lists = buildLists({
    features: data.features.filter((feature) => !names.has(feature.name)),
    screens: data.screens.filter((name) => !names.has(name)),
    faucets: Object.fromEntries(Object.entries(data.faucets).filter(([name]) => !names.has(name))),
    retired: [...data.retired, ...names].toSorted(),
  });

  const copy = mkdtempSync(join(tmpdir(), 'vers-removal-'));

  try {
    if (
      !Bun.spawnSync(
        ['git', 'clone', '--local', '--shared', '--no-checkout', '-q', '--', root, copy],
        readRemovalOptions(root),
      ).success
    ) {
      throw new Error('Cannot initialize removal checkout.');
    }

    const expected = new Map<string, string>();

    const development = paths.filter((path) => /^services\/[^/]+\/\.env\.development$/u.test(path));

    if (development.length > 0) {
      const restored = Bun.spawnSync(
        ['git', 'restore', '--source=HEAD', '--worktree', '--', ...development],
        readRemovalOptions(copy),
      );

      if (!restored.success) {
        throw new Error('Cannot restore tracked service defaults.');
      }

      for (const path of development) {
        const bytes = readFileSync(join(copy, path));

        expected.set(path, Bun.SHA256.hash(bytes, 'hex'));
      }
    }

    for (const path of paths) {
      if (
        folders.some((prefix) => path.startsWith(prefix)) ||
        /(?:^|\/)\.env(?:$|\.)/u.test(path)
      ) {
        continue;
      }

      const source = join(root, path);
      const file = join(copy, path);

      mkdirSync(dirname(file), { recursive: true });

      if (lstatSync(source).isSymbolicLink()) {
        const link = readlinkSync(source);

        if (!resolve(dirname(file), link).startsWith(`${copy}${sep}`)) {
          return [{ check: 8, message: `Cannot verify a link outside the copy at ${path}.` }];
        }

        symlinkSync(link, file);

        expected.set(path, `link:${link}`);
        continue;
      }

      copyFileSync(source, file);

      if (registrations.has(path)) {
        writeRegistration(file, packages);
      }

      expected.set(path, Bun.SHA256.hash(readFileSync(file), 'hex'));
    }

    for (const [path, source] of Object.entries(lists)) {
      const file = join(copy, path);

      mkdirSync(dirname(file), { recursive: true });

      const text = await readFormattedList(path, source);

      writeFileSync(file, text);

      expected.set(path, Bun.SHA256.hash(text, 'hex'));
    }

    const lock = join(copy, 'bun.lock');

    const run = (command: Array<string>) =>
      Bun.spawn([process.execPath, ...command], {
        ...readRemovalOptions(copy),
        stdout: 'inherit',
        stderr: 'inherit',
      }).exited;

    if (expected.has('bun.lock')) {
      if ((await run(['install'])) !== 0) {
        return [{ check: 8, message: 'Fix workspace dependencies after removal.' }];
      }

      expected.set('bun.lock', Bun.SHA256.hash(readFileSync(lock), 'hex'));
    }

    await verify(copy, run);

    const faults: Array<Fault> = [];
    const extra = readPaths(copy, ['--others', '--exclude-per-directory=.gitignore']);

    for (const path of new Set([...paths, ...expected.keys(), ...extra])) {
      const file = join(copy, path);
      const actual = readFingerprint(file);

      if ((expected.get(path) ?? null) !== actual) {
        faults.push({ check: 8, message: `Unexpected change to ${path}` });
      }
    }

    return faults;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

function readPaths(root: string, args: Array<string>) {
  const result = Bun.spawnSync(['git', 'ls-files', '-z', ...args], readRemovalOptions(root));

  if (!result.success) {
    throw new Error(result.stderr.toString());
  }

  return result.stdout.toString().split('\0').filter(Boolean);
}

function writeRegistration(file: string, packages: Set<string>) {
  const pkg = manifest.parse(JSON.parse(readFileSync(file, 'utf8')));
  let changed = false;

  for (const key of packages) {
    if (pkg.dependencies?.[key] === 'workspace:*') {
      delete pkg.dependencies[key];
      changed = true;
    }
  }

  if (changed) {
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  }
}

function readFingerprint(file: string) {
  const stat = lstatSync(file, { throwIfNoEntry: false });

  if (!stat) {
    return null;
  }

  if (stat.isSymbolicLink()) {
    return `link:${readlinkSync(file)}`;
  }

  return Bun.SHA256.hash(readFileSync(file), 'hex');
}
