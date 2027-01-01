import { Spinner, Text } from '@vers/design-system';
import { useEffect, useState } from 'react';
import { AvatarRoster } from '../../avatars';
import { useAvatarList } from '../../device/reads/use-avatar-list';
import { setRosterNews } from '../../device/state/set-roster-news';
import { usePlayStore } from '../../device/state/use-play-store';
import { AVATARS_FAILED } from './constants';
import { DeleteAvatarDialog } from './delete-avatar-dialog';
import { RenameAvatarDialog } from './rename-avatar-dialog';
import { useChooseAvatar } from './use-choose-avatar';

const MOST_OF_A_WAY = 5;

interface Change {
  readonly kind: 'delete' | 'rename';
  readonly avatarID: string;
}

export function AvatarsPage() {
  const list = useAvatarList();
  const activeAvatarID = usePlayStore((state) => state.activeAvatarID);
  const choice = useChooseAvatar();
  const [change, setChange] = useState<Change | null>(null);
  const [news, setNews] = useState(() => usePlayStore.getState().rosterNews);

  // told once, so a later visit to the list doesn't repeat it
  useEffect(() => {
    setRosterNews(null);
  }, []);

  const avatars = list.avatars;

  if (list.hasFailed) {
    return (
      <>
        {news !== null && <output>{news}</output>}
        <Text>{AVATARS_FAILED}</Text>
      </>
    );
  }

  if (avatars === undefined) {
    return <Spinner />;
  }

  const isAtCap = (['trade', 'self-found'] as const).every(
    (way) => avatars.filter((avatar) => avatar.way === way).length >= MOST_OF_A_WAY,
  );

  const changed = avatars.find((avatar) => avatar.avatarID === change?.avatarID);

  const closeChange = () => {
    setChange(null);
  };

  return (
    <>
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
        news={news}
        changes={{
          onDelete: (avatarID) => {
            setChange({ kind: 'delete', avatarID });
          },
          onRename: (avatarID) => {
            setChange({ kind: 'rename', avatarID });
          },
        }}
        onSelect={(avatarID) => {
          setNews(null);

          choice.choose(avatarID);
        }}
      />
      {changed && change?.kind === 'rename' && (
        <RenameAvatarDialog avatar={changed} onClose={closeChange} />
      )}
      {changed && change?.kind === 'delete' && (
        <DeleteAvatarDialog avatar={changed} onClose={closeChange} />
      )}
    </>
  );
}
