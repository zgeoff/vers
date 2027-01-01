import type { PlayerDevice } from '../../create-player-device';

interface Parts {
  readonly store: Pick<PlayerDevice['store'], 'readAvatar'>;
  readonly loader: Pick<PlayerDevice['loader'], 'load'>;
}

// The stage that the saved fight stands at. A device that takes the account over saves the running
// fight before it has that fight's rules, and until then it can't say.
export async function readOpenStage(parts: Parts, avatarID: string) {
  const saved = await parts.store.readAvatar(avatarID);

  if (!saved?.play.openStage) {
    return null;
  }

  const loaded = await parts.loader.load(saved.play.openStage.version.number);

  return loaded.kind === 'loaded' ? loaded.rules.readCore(saved.play.core).openStage : null;
}
