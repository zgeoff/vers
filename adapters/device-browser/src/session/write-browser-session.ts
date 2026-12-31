import { ONLY_KEY } from '../constants';
import { withInstall } from '../with-install';
import type { SavedSession } from '../with-install';
import { buildSessionChannelName } from './build-session-channel-name';

// The page calls it after each login, and with null after a sign-out.
export async function writeBrowserSession(name: string, accountID: string | null): Promise<void> {
  const session: SavedSession | null =
    accountID === null ? null : { accountID, signInID: crypto.randomUUID() };

  await withInstall<unknown>(name, (database) =>
    session ? database.put('session', session, ONLY_KEY) : database.delete('session', ONLY_KEY),
  );

  const channel = new BroadcastChannel(buildSessionChannelName(name));

  channel.postMessage(session?.signInID ?? null);
  channel.close();
}
