import { useMutation, useMutationState } from '@tanstack/react-query';
import { useSavedCopy } from '../../device/reads/use-saved-copy';
import { useGameParts } from '../../device/use-game-parts';

interface Update {
  readonly open: () => void;

  // what the button says
  readonly action: string;

  // from the press until the newer version opens in place of this one
  readonly isOpening: boolean;

  // null unless the newer version still has to come to this device
  readonly progress: string | null;

  // null unless the last press opened no newer version
  readonly failure: string | null;
}

const UPDATE_KEY = ['update'];

// Opens a newer version of the game. A download can take minutes, and the player may go to another
// screen meanwhile, so each screen shows how the last press went, wherever it was.
export function useUpdate(): Update {
  const hasUpdate = useSavedCopy().hasUpdate;

  const press = useMutation({
    networkMode: 'always',
    mutationKey: UPDATE_KEY,
    mutationFn: useGameParts().copy.update,
  });

  const last = useMutationState({
    filters: { mutationKey: UPDATE_KEY },
    select: (mutation) => mutation.state,
  }).at(-1);

  const hasFailed = last?.status === 'error' || last?.data === false;
  const isOpening = last !== undefined && last.status !== 'idle' && !hasFailed;

  return {
    open: () => {
      press.mutate();
    },
    action: isOpening ? 'Updating…' : 'Update',
    isOpening,
    progress:
      isOpening && !hasUpdate ? 'Downloading the new version. This can take a few minutes.' : null,
    failure: hasFailed ? formatFailure(hasUpdate) : null,
  };
}

// a browser keeps the version that it has open for as long as two tabs show the game
function formatFailure(hasUpdate: boolean): string {
  return hasUpdate
    ? 'The new version couldn’t open. If the game is open in another tab, close it. Then try again.'
    : 'No newer version came. Check your connection and your free storage, then try again in a few minutes.';
}
