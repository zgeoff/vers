import { useGameParts } from '../../device/use-game-parts';
import { CentredMessage } from '../../game/frame/centred-message';
import { OtherPlay } from './other-play';
import { UpdateLine } from './update-line';
import { useSitePage } from './use-site-page';

// what a player with no account on this device sees first
export function FirstScreen() {
  const signIn = useSitePage(useGameParts().openSignIn);

  return (
    <CentredMessage
      action="Sign in"
      failure={signIn.failure}
      onAct={() => {
        signIn.open();
      }}
      text="Signing in brings your game here. Play that another device hasn’t sent yet is lost."
      title="Sign in to play"
    >
      <UpdateLine />
      <OtherPlay />
    </CentredMessage>
  );
}
