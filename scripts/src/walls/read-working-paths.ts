import { readPaths } from './read-paths';

// every file of the working copy that git doesn't ignore
export function readWorkingPaths(root: string): ReadonlyArray<string> {
  const deleted = new Set(readPaths(root, ['--deleted']));

  const paths = readPaths(root, ['--cached', '--others', '--exclude-per-directory=.gitignore']);

  return [...new Set(paths)].filter((path) => !deleted.has(path));
}
