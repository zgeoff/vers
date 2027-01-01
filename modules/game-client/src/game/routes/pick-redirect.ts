import type { GamePath } from '../../address';
import type { GameRoute } from './pick-route';

interface RedirectInput {
  readonly route: GameRoute | null;
  readonly activeAvatarID: string | null;

  // null until the account's avatars are known
  readonly avatarCount: number | null;
}

// where the player goes in place of a path with no screen, or a screen that needs an avatar
export function pickRedirect(input: RedirectInput): GamePath | null {
  if (input.route === null) {
    return '/respite';
  }

  if (!input.route.needsAvatar || input.activeAvatarID !== null || input.avatarCount === null) {
    return null;
  }

  return input.avatarCount === 0 ? '/avatars/create' : '/avatars';
}
