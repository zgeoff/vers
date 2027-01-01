// The router still holds the original game's screens, and matches their paths in any case
const ORIGINAL_SCREEN =
  /^\/(?:activity|avatars?|codex|explore|market|respite|settings|stash)(?:\/[^?#]*)?(?=[?#]|$)/iu;

export function pickPlayPath(path: string): string | null {
  const screen = ORIGINAL_SCREEN.exec(path)?.[0];

  return screen === undefined ? null : `/play${screen.toLowerCase()}${path.slice(screen.length)}`;
}
