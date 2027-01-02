import { join } from 'node:path';
import type { ToyName } from './types';

const CODE = new Bun.Glob('{apps,modules,services,libs,adapters}/*/src/**/*.{ts,tsx,mts,cts}');

// what an install writes, and the tests, whose stand-ins a removal never breaks
const LEFT_OUT =
  /\/node_modules\/|\/styled-system\/|\.(?:test|spec|bench)\.[cm]?tsx?$|\/(?:test-utils|e2e)\//u;

// These tests play the real game in a browser or a window, so one that presses a feature's button
// fails once the feature is gone, and no type check says so.
const DEVICE_SUITES = new Bun.Glob(
  'testing/{device-suite,device-browser-test}/**/*.{ts,tsx,mts,cts}',
);

const APP_SUITES = new Bun.Glob('apps/*/e2e/**/*.{ts,tsx,mts,cts}');

interface Names {
  // each feature and effect, without its `effect-`
  readonly names: ReadonlyArray<string>;

  // those that are effects, whose tests go only from a folder with the `effect-`
  readonly effects: ReadonlyArray<string>;

  // each kind of fight, which the game client alone may not name
  readonly kinds: ReadonlyArray<string>;

  // the generated lists, which alone name every one
  readonly lists: ReadonlyArray<string>;
}

// Lists each file that names a feature or an effect outside that one's own folders, and each file of
// the game client that names a kind of fight. An import rule misses a name in a string, a type or a
// variable.
export async function readToyNames(root: string, data: Names): Promise<Array<ToyName>> {
  const toys = data.names.map((name) => {
    const folder = data.effects.includes(name) ? `effect-${name}` : name;

    return {
      name,
      pattern: buildNamePattern(name),
      tests: `testing/device-suite/e2e/${folder}/`,
    };
  });

  const kinds = data.kinds.map((name) => ({ name, pattern: buildNamePattern(name) }));
  const found: Array<ToyName> = [];
  const code = [...CODE.scanSync({ cwd: root })].filter((path) => !LEFT_OUT.test(path));

  const played = [
    ...DEVICE_SUITES.scanSync({ cwd: root }),
    ...APP_SUITES.scanSync({ cwd: root }),
  ].filter((path) => !path.includes('/node_modules/'));

  for (const path of [...code, ...played].toSorted()) {
    if (data.lists.includes(path)) {
      continue;
    }

    const text = await Bun.file(join(root, path)).text();

    for (const toy of toys) {
      const isOwn = path.startsWith(toy.tests) || isOwnFile(path, toy.name);

      if (!isOwn && toy.pattern.test(text)) {
        found.push({ path, name: toy.name });
      }
    }

    if (path.startsWith('modules/game-client/')) {
      found.push(
        ...kinds
          .filter((kind) => kind.pattern.test(text))
          .map((kind) => ({ path, name: kind.name })),
      );
    }
  }

  return found;
}

// Finds `drop-journal` in `drop_journal`, `dropJournal`, `openDropJournal` and `DROP_JOURNAL`, and
// never `shop` in `workshop` or `shopping`.
function buildNamePattern(name: string) {
  const [first = '', ...others] = name.split('-');

  const later = others.map(
    (word) => `[-_ ]?[${getCapital(word)}${word.charAt(0)}]${word.slice(1)}`,
  );

  const tail = `${first.slice(1)}${later.join('')}(?![a-z])`;
  const shouted = name.replaceAll('-', '_').toUpperCase();

  return new RegExp(
    [
      `(?<![A-Za-z])${first.charAt(0)}${tail}`,
      `(?<![A-Z])${getCapital(first)}${tail}`,
      `(?<![A-Z])${shouted}(?![A-Z])`,
    ].join('|'),
    'u',
  );
}

function getCapital(word: string) {
  return word.charAt(0).toUpperCase();
}

function isOwnFile(path: string, name: string) {
  const [area, folder = '', , inner] = path.split('/');

  if (area === 'libs') {
    return folder === `${name}-contract`;
  }

  if (area === 'adapters') {
    return folder.startsWith(`${name}-`);
  }

  return (
    area === 'modules' &&
    (folder === name ||
      folder === `effect-${name}` ||
      (folder.includes('-and-') && folder.split('-and-').includes(name)) ||
      (folder === 'game-client' && inner === name))
  );
}
