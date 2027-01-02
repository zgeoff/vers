import type { SystemName } from './types';

// The command that unpacks a downloaded build. Windows has a tar that reads a zip too, and it goes by
// its whole path, because Git brings another that doesn't.
export function buildUnpackCommand(
  system: SystemName,
  archive: string,
  folder: string,
): ReadonlyArray<string> {
  const tar = system === 'windows' ? String.raw`C:\Windows\System32\tar.exe` : 'tar';

  return [tar, '-xf', archive, '-C', folder];
}
