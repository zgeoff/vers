import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { SessionLine } from './session-line';

// play goes on after the session ends, and only a new sign-in sends it
export function SignInLine() {
  const openSignIn = useGameParts().openSignIn;
  const mustSignIn = usePlayStore((state) => state.status?.mustSignIn === true);

  if (!mustSignIn) {
    return null;
  }

  return (
    <SessionLine
      action="Sign in"
      onAct={openSignIn}
      text="Your session has ended. Play goes on, and is sent once you sign in."
    />
  );
}
