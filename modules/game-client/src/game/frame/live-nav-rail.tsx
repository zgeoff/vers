import { pickCurrentRun } from '../../device/pick-current-run';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import type { CurrentRun } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { collectPlayFeatures } from '../../feature-host/collect-play-features';
import { listFeatures } from '../../feature-host/list-features';
import { NavRail } from '../../navigation';

const FEATURES = listFeatures();

export function LiveNavRail() {
  const kind = useGameParts().play.kind;
  const avatar = useSavedAvatar().data;
  const run = avatar ? pickCurrentRun(avatar) : null;

  return (
    <NavRail
      avatarName={avatar?.identity.name ?? null}
      features={collectPlayFeatures(FEATURES, kind).map((feature) => ({
        Glyph: feature.screen.Icon,
        label: feature.screen.title,
        to: feature.path,
      }))}
      run={pickRunState(run)}
    />
  );
}

function pickRunState(run: CurrentRun | null) {
  if (run === null) {
    return 'none';
  }

  return run.waitsAfter === null ? 'going' : 'waiting';
}
