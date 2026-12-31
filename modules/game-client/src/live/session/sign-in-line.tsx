import { Button, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';

// clear of the sheet's close button
const line = css({
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '4',
  paddingLeft: '6',
  paddingRight: '16',
  paddingTop: '4',
});

// play goes on after the session ends, and only a new sign-in sends it
export function SignInLine() {
  const openSignIn = useGameParts().openSignIn;
  const mustSignIn = usePlayStore((state) => state.status?.mustSignIn === true);

  if (!mustSignIn) {
    return null;
  }

  return (
    <div className={line}>
      <Text>Your session has ended. Play goes on, and is sent once you sign in.</Text>
      <Button onClick={openSignIn}>Sign in</Button>
    </div>
  );
}
