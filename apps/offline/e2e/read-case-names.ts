import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Playwright's loader can't import the shared cases, so Bun lists them.
export function readCaseNames(): ReadonlyArray<string> {
  const output = execFileSync('bun', ['run', '--silent', 'case-names'], {
    cwd: fileURLToPath(new URL('../../../testing/device-browser-test', import.meta.url)),
    encoding: 'utf8',
  });

  const names = output.split('\n').filter((name) => name !== '');

  if (names.length === 0 || new Set(names).size !== names.length) {
    throw new Error('Each shared store case needs a name of its own');
  }

  return names;
}
