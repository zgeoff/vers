import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SAVE_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';
import { CentredMessage } from '../../game/frame/centred-message';

// Play has ended on this device while the page was open. Another device took it, or another tab
// signed out.
export function PlayHere() {
  const device = useGameParts().device;
  const queryClient = useQueryClient();

  const signIn = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      await device.signIn();

      // after a sign-out there is no account to play, and the page then asks for a sign-in
      await queryClient.invalidateQueries({ queryKey: [SAVE_KEY] });
    },
  });

  return (
    <CentredMessage
      action={signIn.isPending ? 'Signing in…' : 'Play here'}
      onAct={() => {
        signIn.mutate();
      }}
      text="Playing here brings your game back. Play that another device hasn’t sent yet is lost."
      title="Your game has left this device"
    />
  );
}
