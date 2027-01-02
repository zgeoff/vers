import type { SystemName } from './types';

// The command that opens a page in the player's own browser. The address goes as one argument, so no
// shell reads it.
export function buildPageCommand(system: SystemName, address: string): ReadonlyArray<string> {
  return system === 'windows'
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', address]
    : ['xdg-open', address];
}
