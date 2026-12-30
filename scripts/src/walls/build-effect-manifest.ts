import { isRecord } from '@zgeoff/std';
import { getEffectPackage } from './get-effect-package';

export const rulesManifest = 'modules/simulation/rules/package.json';

export function buildEffectManifest(
  source: string,
  names: ReadonlyArray<string>,
  removed: ReadonlyArray<string>,
): string | null {
  let pkg: unknown;

  try {
    pkg = JSON.parse(source);
  } catch {
    return null;
  }

  if (!isRecord(pkg) || pkg['name'] !== '@vers/rules') {
    return null;
  }

  const dependencies = Object.hasOwn(pkg, 'dependencies') ? pkg['dependencies'] : {};

  if (
    !isRecord(dependencies) ||
    Object.values(dependencies).some((value) => typeof value !== 'string')
  ) {
    return null;
  }

  const space = source.includes('\n  "') ? 2 : 0;
  const newline = source.endsWith('\n') ? '\n' : '';
  const serialize = () => JSON.stringify(pkg, null, space) + newline;

  if (serialize() !== source) {
    return null;
  }

  for (const name of [...names, ...removed]) {
    const key = getEffectPackage(name);

    if (Object.hasOwn(dependencies, key) && dependencies[key] !== 'workspace:*') {
      return null;
    }

    for (const extra of [
      pkg['devDependencies'],
      pkg['peerDependencies'],
      pkg['optionalDependencies'],
    ]) {
      if (isRecord(extra) && Object.hasOwn(extra, key)) {
        return null;
      }
    }
  }

  const keys = Object.keys(dependencies);

  if (keys.some((key, index) => index > 0 && key < (keys[index - 1] ?? ''))) {
    return null;
  }

  for (const name of removed) {
    delete dependencies[getEffectPackage(name)];
  }

  for (const name of names) {
    dependencies[getEffectPackage(name)] = 'workspace:*';
  }

  if (names.length > 0 || removed.length > 0) {
    pkg['dependencies'] = Object.fromEntries(
      Object.keys(dependencies)
        .toSorted()
        .map((key) => [key, dependencies[key]]),
    );
  }

  return serialize();
}
