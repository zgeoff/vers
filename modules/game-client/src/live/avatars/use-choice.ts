import { useMutation } from '@tanstack/react-query';
import type { DeviceLink } from '@vers/device-contract';
import { useGameParts } from '../../device/use-game-parts';
import { formatChoiceFailure } from './format-choice-failure';
import type { ChoiceAnswer } from './format-choice-failure';

interface ChoiceCall {
  readonly call: (device: DeviceLink) => Promise<ChoiceAnswer>;
  readonly onDone?: () => void;
}

interface Choice {
  readonly isPending: boolean;

  // why the last change wasn't made, in words
  readonly failure: string | null;
  readonly submitChange: (change: ChoiceCall) => void;
  readonly clear: () => void;
}

// One change to the avatar at a time. The device tells the page to read the save again after each.
export function useChoice(): Choice {
  const device = useGameParts().device;

  const change = useMutation({
    networkMode: 'always',
    mutationFn: async (input: ChoiceCall) => {
      const answer = await input.call(device);

      const failure = formatChoiceFailure(answer);

      if (failure === null) {
        input.onDone?.();
      }

      return failure;
    },
  });

  return {
    isPending: change.isPending,
    failure: change.isError ? 'Something went wrong. Try again.' : (change.data ?? null),
    submitChange: change.mutate,
    clear: change.reset,
  };
}
