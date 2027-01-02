import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useGameParts } from '../../device/use-game-parts';

const list = css({
  alignItems: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: '3',
});

// The way to the other kind of play, from a page that can't play its own. It names each avatar that
// waits there.
export function OtherPlay() {
  const play = useGameParts().play;

  if (play.kind === 'account' && !play.canPlayOffline) {
    return null;
  }

  return (
    <div className={list}>
      {play.others.map((avatar) => (
        <Button
          key={avatar.avatarID}
          onClick={() => {
            play.openOther(avatar.avatarID);
          }}
        >
          Play {avatar.name}
          {play.kind === 'account' && ', completely offline'}
        </Button>
      ))}
      {play.others.length === 0 && (
        <Button
          onClick={() => {
            play.openOther(null);
          }}
        >
          {play.kind === 'account' ? 'Play completely offline' : 'Play with your account'}
        </Button>
      )}
    </div>
  );
}
