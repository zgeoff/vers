import { closeSync, fsyncSync, openSync, renameSync, writeFileSync } from 'node:fs';

// Puts the text at the path in one step, so a crash leaves the old file or the new one. Only the
// system's own user can read it.
export function writeWholeFile(path: string, text: string): void {
  const draft = `${path}.draft`;
  const file = openSync(draft, 'w', 0o600);

  try {
    writeFileSync(file, text);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }

  renameSync(draft, path);
}
