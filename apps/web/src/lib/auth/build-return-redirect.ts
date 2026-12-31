import { redirect } from '@tanstack/react-router';
import { toSafeRedirectPath } from './to-safe-redirect-path';

// Sends the player back to where they came from. The router has no route for the game's own page, so
// the browser loads that one whole.
export function buildReturnRedirect(candidate: string | null | undefined, fallback: string) {
  const href = toSafeRedirectPath(candidate, fallback);

  return redirect({ href, reloadDocument: /^\/play(?:[/?#]|$)/u.test(href) });
}
