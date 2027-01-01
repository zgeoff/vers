import { isRecord } from '@zgeoff/std';

// Lists the wanted packages among a manifest's dependencies, and drops each workspace package that
// is gone. Returns null for a manifest that it can't write back byte for byte.
export function buildManifest(
  source: string,
  wanted: ReadonlyArray<string>,
  present: ReadonlySet<string>,
): string | null {
  let pkg: unknown;

  try {
    pkg = JSON.parse(source);
  } catch {
    return null;
  }

  if (!isRecord(pkg)) {
    return null;
  }

  const space = source.includes('\n  "') ? 2 : 0;
  const newline = source.endsWith('\n') ? '\n' : '';
  const serialize = () => JSON.stringify(pkg, null, space) + newline;

  if (serialize() !== source) {
    return null;
  }

  const dependencies = pkg['dependencies'] ?? {};

  if (!isRecord(dependencies) || !isSorted(Object.keys(dependencies))) {
    return null;
  }

  const sections = [pkg['devDependencies'], pkg['peerDependencies'], pkg['optionalDependencies']];

  for (const key of wanted) {
    if (
      (dependencies[key] ?? 'workspace:*') !== 'workspace:*' ||
      sections.some((section) => isRecord(section) && Object.hasOwn(section, key))
    ) {
      return null;
    }
  }

  const kept = Object.entries(dependencies).filter(
    ([key, version]) => version !== 'workspace:*' || present.has(key),
  );

  const listed = new Map<string, unknown>(kept);

  for (const key of wanted) {
    listed.set(key, 'workspace:*');
  }

  const names = [...listed.keys()].toSorted();

  if (names.length > 0 || Object.hasOwn(pkg, 'dependencies')) {
    pkg['dependencies'] = Object.fromEntries(names.map((key) => [key, listed.get(key)]));
  }

  return serialize();
}

function isSorted(keys: ReadonlyArray<string>) {
  return keys.every((key, index) => index === 0 || key >= (keys[index - 1] ?? ''));
}
