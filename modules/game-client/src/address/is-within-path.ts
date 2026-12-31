import type { GamePath } from './types';

export function isWithinPath(current: string, path: GamePath): boolean {
  return current === path || current.startsWith(`${path}/`);
}
