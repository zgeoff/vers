import { readRemovalOptions } from './read-removal-options';

export function readPaths(root: string, args: ReadonlyArray<string>) {
  const result = Bun.spawnSync(['git', 'ls-files', '-z', ...args], readRemovalOptions(root));

  if (!result.success) {
    throw new Error(result.stderr.toString());
  }

  return result.stdout.toString().split('\0').filter(Boolean);
}
