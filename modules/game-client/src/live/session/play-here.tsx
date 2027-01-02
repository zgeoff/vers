import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DeviceOutputs, NoAnswer } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { GameLink } from '../../address/game-link';
import { SAVE_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';
import { CentredMessage } from '../../game/frame/centred-message';
import { formatStop } from './format-stop';
import { UpdateLine } from './update-line';

// Play has ended on this device while the page was open. Another device took it, or another tab
// signed out.
export function PlayHere() {
  const device = useGameParts().device;
  const queryClient = useQueryClient();

  const signIn = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const answer = await device.signIn();

      // after a sign-out there is no account to play, and the page then asks for a sign-in
      await queryClient.invalidateQueries({ queryKey: [SAVE_KEY] });

      return answer;
    },
  });

  return (
    <CentredMessage
      action={signIn.isPending ? 'Signing in…' : 'Play here'}
      failure={signIn.data ? formatFailure(signIn.data) : null}
      onAct={() => {
        signIn.mutate();
      }}
      text="Playing here brings your game back. Play that another device hasn’t sent yet is lost."
      title="Your game has left this device"
    >
      <UpdateLine />
      <GameLink look="button" to="/settings">
        Open settings or log out
      </GameLink>
    </CentredMessage>
  );
}

const NEEDS_CONNECTION = 'Playing here needs a connection. Try again once you are online.';

function formatFailure(answer: DeviceOutputs['signIn'] | NoAnswer): string | null {
  return match(answer)
    .with({ kind: 'signed-in' }, () => null)
    .with({ kind: 'no-answer' }, () => NEEDS_CONNECTION)
    .with(
      { kind: 'later-sign-in-won' },
      () => 'You opened the game on another device after that, and it plays there.',
    )
    .with({ kind: 'stopped' }, (stopped) =>
      stopped.reason === 'needs-connection'
        ? NEEDS_CONNECTION
        : formatStop(stopped.reason, { isOffline: false, mustSignIn: false, mustUpdate: false }),
    )
    .exhaustive();
}
