// The screens had these addresses before they moved under /play, and a path matches in any case
const MOVED_SCREEN =
  /^\/(?:activity|avatars?|codex|explore|respite|settings|stash)(?:\/[^?#]*)?(?=[?#]|$)/iu;

// The game has no market, and /play leads on to the player's first screen
const MARKET = /^\/market(?=[/?#]|$)/iu;

export function pickPlayPath(path: string): string | null {
  if (MARKET.test(path)) {
    return '/play';
  }

  const screen = MOVED_SCREEN.exec(path)?.[0];

  return screen === undefined ? null : `/play${screen.toLowerCase()}${path.slice(screen.length)}`;
}
