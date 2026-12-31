import { Spinner } from '@vers/design-system';
import { ignoreRejection } from '@zgeoff/std';
import type { SignOutEnd } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { CentredMessage } from '../../game/frame/centred-message';
import { endSession } from './end-session';

// what the page shows between the device's sign-out and the end of the app's session
export function SignOutEnding(props: Readonly<{ signOut: SignOutEnd }>) {
  const parts = useGameParts();
  const signOut = props.signOut;

  if (signOut.step !== 'failed') {
    return <Spinner />;
  }

  return (
    <CentredMessage
      action="Try again"
      onAct={() => {
        ignoreRejection(endSession(parts, signOut.accountID), 'a failed end shows this again');
      }}
      text="Check your connection and try again."
      title="Log out didn’t finish"
    />
  );
}
