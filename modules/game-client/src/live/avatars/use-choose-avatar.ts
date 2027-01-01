import { useMutation } from '@tanstack/react-query';
import { useAddress } from '../../address/use-address';
import { readPlayingAvatar } from '../../device/read-playing-avatar';
import { setActiveAvatar } from '../../device/state/set-active-avatar';
import { useGameParts } from '../../device/use-game-parts';

const BROKEN = 'Something went wrong selecting that avatar';

// Makes an avatar the one that the page shows and the device plays, then opens the map. The message
// says why it couldn't.
export function useChooseAvatar() {
  const device = useGameParts().device;
  const address = useAddress();

  const choice = useMutation({
    networkMode: 'always',
    mutationFn: async (avatarID: string): Promise<string | null> => {
      const answer = await device.chooseAvatar({ avatarID });

      if (answer.kind === 'chosen') {
        setActiveAvatar(avatarID);

        address.open('/explore');

        return null;
      }

      if (answer.kind === 'no-answer') {
        return BROKEN;
      }

      if (answer.reason === 'needs-connection') {
        return 'This avatar was never opened on this device. Connect to the network to open it.';
      }

      if (answer.reason === 'other-tab-plays') {
        return 'The game plays in another tab. Switch your avatar there.';
      }

      const playing =
        answer.reason === 'another-avatar-is-playing' ? await readPlayingAvatar(device) : null;

      return playing
        ? `${playing.name} is out on an activity — finish or stop it to switch`
        : BROKEN;
    },
  });

  return {
    choose: (avatarID: string, onFailure?: (message: string) => void) => {
      choice.mutate(avatarID, {
        onSettled: (failure, error) => {
          const message = error ? BROKEN : failure;

          if (typeof message === 'string') {
            onFailure?.(message);
          }
        },
      });
    },
    isPending: choice.isPending,
    message: choice.isError ? BROKEN : (choice.data ?? null),
  };
}
