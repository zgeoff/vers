// The router still holds the original game's screens, and matches their paths in any case
const ORIGINAL_SCREEN =
  /^\/(?:activity|avatars?|codex|explore|market|respite|settings|stash)(?=[/?#]|$)/iu;

// Gives the address under /play for a path that the original game had, or null for any other path.
// The game opens its first screen for a path that it doesn't know.
export function pickPlayPath(path: string): string | null {
  return ORIGINAL_SCREEN.test(path) ? `/play${path}` : null;
}
