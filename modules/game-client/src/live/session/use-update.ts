import { useMutation, useMutationState } from '@tanstack/react-query';
import { useGameParts } from '../../device/use-game-parts';

interface Update {
  readonly open: () => void;

  // from the press until the newer version opens in place of this one
  readonly isOpening: boolean;

  // null unless the last press opened no newer version
  readonly failure: string | null;
}

const UPDATE_KEY = ['update'];

// Opens a newer version of the game. A download can take minutes, and the player may go to another
// screen meanwhile, so each screen shows how the last press went, wherever it was.
export function useUpdate(): Update {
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

  return {
    open: () => {
      press.mutate();
    },
    isOpening: last !== undefined && last.status !== 'idle' && !hasFailed,
    failure: hasFailed
      ? 'The new version couldn’t be downloaded. Check your connection and your free storage, then try again in a few minutes.'
      : null,
  };
}
