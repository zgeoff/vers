import { redirect } from '@tanstack/react-router';
import { pickPlayPath } from '../pick-play-path';
import { toSafeRedirectPath } from './to-safe-redirect-path';

// Sends the player back to where they came from. An address of the original game, which a saved link
// to a sign-in page can hold, leads to the same screen under /play. The router has no route for the
// game's own page, so the browser loads that one whole.
export function buildReturnRedirect(candidate: string | null | undefined, fallback: string) {
  const path = toSafeRedirectPath(candidate, fallback);
  const href = pickPlayPath(path) ?? path;

  return redirect({ href, reloadDocument: /^\/play(?:[/?#]|$)/u.test(href) });
}
