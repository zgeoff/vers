import { Button, Spinner, Text } from '@vers/design-system';
import { useEffect, useState } from 'react';
import { AvatarRoster } from '../../avatars';
import { useAvatarList } from '../../device/reads/use-avatar-list';
import { setRosterNews } from '../../device/state/set-roster-news';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { OtherPlay } from '../session/other-play';
import { AVATARS_FAILED } from './constants';
import { DeleteAvatarDialog } from './delete-avatar-dialog';
import { joinRosters } from './join-rosters';
import { RenameAvatarDialog } from './rename-avatar-dialog';
import { useChooseAvatar } from './use-choose-avatar';

interface Change {
  readonly kind: 'delete' | 'rename';
  readonly avatarID: string;
}

export function AvatarsPage() {
  const play = useGameParts().play;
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
        <OtherPlay />
      </>
    );
  }

  if (avatars === undefined) {
    return <Spinner />;
  }

  const roster = joinRosters(play, avatars);
  const changed = avatars.find((avatar) => avatar.avatarID === change?.avatarID);

  const closeChange = () => {
    setChange(null);
  };

  return (
    <>
      <AvatarRoster
        activeAvatarID={activeAvatarID}
        avatars={roster.avatars}
        isAtCap={roster.isAtCap}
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

          if (play.others.some((avatar) => avatar.avatarID === avatarID)) {
            play.openOther(avatarID);
          } else {
            choice.choose(avatarID);
          }
        }}
      >
        {/* an account can have avatars that this browser never listed */}
        {play.kind === 'offline' && (
          <Button
            onClick={() => {
              play.openOther(null);
            }}
          >
            See your account’s avatars
          </Button>
        )}
      </AvatarRoster>
      {changed && change?.kind === 'rename' && (
        <RenameAvatarDialog avatar={changed} onClose={closeChange} />
      )}
      {changed && change?.kind === 'delete' && (
        <DeleteAvatarDialog avatar={changed} onClose={closeChange} />
      )}
    </>
  );
}
