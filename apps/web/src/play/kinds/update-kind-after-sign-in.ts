import { writePlayKind } from '@vers/game-client/kinds';
import { NEW_SIGN_IN_COOKIE } from '../constants';

// A player who has signed in to the site since the last page opened wants the account's avatars. It
// removes the site's cookie, so a later choice of an offline avatar stands.
export function updateKindAfterSignIn(
  page: Pick<Document, 'cookie'>,
  storage: Pick<Storage, 'setItem'>,
): void {
  if (!page.cookie.split('; ').includes(`${NEW_SIGN_IN_COOKIE}=1`)) {
    return;
  }

  page.cookie = `${NEW_SIGN_IN_COOKIE}=; Path=/play; Max-Age=0`;

  writePlayKind(storage, 'account');
}
