import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { SessionLine } from './session-line';
import { useSitePage } from './use-site-page';

// play goes on after the session ends, until its time runs out, and only a new sign-in sends it
export function SignInLine() {
  const signIn = useSitePage(useGameParts().openSignIn);
  const mustSignIn = usePlayStore((state) => state.status?.mustSignIn === true);
  const hasStopped = usePlayStore((state) => state.status?.doing.kind === 'stopped');

  if (!mustSignIn) {
    return null;
  }

  return (
    <SessionLine
      action="Sign in"
      failure={signIn.failure}
      onAct={() => {
        signIn.open();
      }}
      text={
        hasStopped
          ? 'Your session has ended. Your play is sent once you sign in.'
          : 'Your session has ended. Play goes on, and is sent once you sign in.'
      }
    />
  );
}
