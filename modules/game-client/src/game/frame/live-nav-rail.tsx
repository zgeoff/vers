import { pickCurrentRun } from '../../device/pick-current-run';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { listFeatures } from '../../feature-host/list-features';
import { NavRail } from '../../navigation';

const FEATURES = listFeatures().map((feature) => ({
  Glyph: feature.screen.Icon,
  label: feature.screen.title,
  to: feature.path,
}));

export function LiveNavRail() {
  const avatar = useSavedAvatar().data;

  return (
    <NavRail
      avatarName={avatar?.identity.name ?? null}
      features={FEATURES}
      hasActivity={avatar ? pickCurrentRun(avatar) !== null : false}
    />
  );
}
