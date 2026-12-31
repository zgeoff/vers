import { pickCurrentRun } from '../../device/pick-current-run';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { NavRail } from '../../navigation';

export function LiveNavRail() {
  const avatar = useSavedAvatar().data;

  return (
    <NavRail
      avatarName={avatar?.identity.name ?? null}
      hasActivity={avatar ? pickCurrentRun(avatar) !== null : false}
      hasMarket={false}
    />
  );
}
