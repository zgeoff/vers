import { pickCurrentRun } from '../../device/pick-current-run';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { useGameParts } from '../../device/use-game-parts';
import { listFeatures } from '../../feature-host/list-features';
import { NavRail } from '../../navigation';

const FEATURES = listFeatures();

export function LiveNavRail() {
  const isOffline = useGameParts().play.kind === 'offline';
  const avatar = useSavedAvatar().data;

  return (
    <NavRail
      avatarName={avatar?.identity.name ?? null}
      features={FEATURES.filter((feature) => !(isOffline && feature.needsServer)).map(
        (feature) => ({
          Glyph: feature.screen.Icon,
          label: feature.screen.title,
          to: feature.path,
        }),
      )}
      hasActivity={avatar ? pickCurrentRun(avatar) !== null : false}
    />
  );
}
