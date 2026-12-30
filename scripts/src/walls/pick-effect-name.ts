import { basename } from 'node:path';

const prefix = 'effect-';

export function pickEffectName(folder: string): string | null {
  const name = basename(folder);

  return name.startsWith(prefix) ? name.slice(prefix.length) : null;
}
