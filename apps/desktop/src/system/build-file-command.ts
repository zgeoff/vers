import { dirname } from 'node:path';
import type { SystemName } from './types';

// The command that shows a file where it lies.
export function buildFileCommand(system: SystemName, path: string): ReadonlyArray<string> {
  return system === 'windows' ? ['explorer.exe', `/select,${path}`] : ['xdg-open', dirname(path)];
}
