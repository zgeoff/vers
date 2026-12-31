import { Spinner } from '@vers/design-system';
import { AvatarRoster } from '../../avatars';
import { useAvatarList } from '../../device/reads/use-avatar-list';
import { usePlayStore } from '../../device/state/use-play-store';
import { useChooseAvatar } from './use-choose-avatar';

const MOST_OF_A_WAY = 5;

export function AvatarsPage() {
  const list = useAvatarList();
  const activeAvatarID = usePlayStore((state) => state.activeAvatarID);
  const choice = useChooseAvatar();
  const avatars = list.avatars;

  if (avatars === undefined) {
    return <Spinner />;
  }

  const isAtCap = (['trade', 'self-found'] as const).every(
    (way) => avatars.filter((avatar) => avatar.way === way).length >= MOST_OF_A_WAY,
  );

  return (
    <AvatarRoster
      activeAvatarID={activeAvatarID}
      avatars={avatars.map((avatar) => ({
        id: avatar.avatarID,
        name: avatar.name,
        level: avatar.level,
        way: avatar.way,
      }))}
      isAtCap={isAtCap}
      isPending={choice.isPending}
      message={choice.message}
      onSelect={(avatarID) => {
        choice.choose(avatarID);
      }}
    />
  );
}
