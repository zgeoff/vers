import { openLink, unbuilt } from '@vers/caller';
import type { AccountsParts } from './types';

export async function startAccounts(parts: AccountsParts) {
  const running = await openLink(
    parts.link,
    { page: unbuilt, services: { readSession: unbuilt } },
    parts.file,
  );

  return running;
}
