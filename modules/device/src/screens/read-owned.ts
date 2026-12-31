import type { PlayPorts } from '../types';

// The saved avatar, when it belongs to the account that is signed in.
export async function readOwned(ports: Pick<PlayPorts, 'session' | 'store'>, avatarID: string) {
  const session = await ports.session.readSession();
  const avatar = await ports.store.readAvatar(avatarID);

  return avatar && avatar.identity.accountID === session?.accountID ? avatar : null;
}
