// The router still holds the original game's screens, and matches their paths in any case
const ORIGINAL_SCREEN =
  /^\/(?:activity|avatars?|codex|explore|respite|settings|stash)(?:\/[^?#]*)?(?=[?#]|$)/iu;

// The game has no market, and /play leads on to the player's first screen
const ORIGINAL_MARKET = /^\/market(?=[/?#]|$)/iu;

export function pickPlayPath(path: string): string | null {
  if (ORIGINAL_MARKET.test(path)) {
    return '/play';
  }

  const screen = ORIGINAL_SCREEN.exec(path)?.[0];

  return screen === undefined ? null : `/play${screen.toLowerCase()}${path.slice(screen.length)}`;
}
