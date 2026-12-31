// whether the address belongs to the game's page, which `/player` does not
export function isGamePath(path: string): boolean {
  return path === '/play' || path.startsWith('/play/');
}
