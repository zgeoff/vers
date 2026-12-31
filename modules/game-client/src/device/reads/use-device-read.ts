import { useQuery } from '@tanstack/react-query';
import type { DeviceLink, NoAnswer } from '@vers/device-contract';
import { isRecord } from '@zgeoff/std';
import { SAVE_KEY } from '../constants';
import { useGameParts } from '../use-game-parts';

interface DeviceRead<Answer> {
  // the call's name, then the avatar that it is about
  readonly key: ReadonlyArray<string>;
  readonly isEnabled?: boolean;
  readonly read: (device: DeviceLink) => Promise<Answer | NoAnswer>;
}

const RETRY_MS = 500;
const MOST_FAULTS = 3;

// Reads the save through the device, which needs no connection. The device says when to read again.
export function useDeviceRead<Answer>(input: DeviceRead<Answer>) {
  const device = useGameParts().device;

  return useQuery({
    queryKey: [SAVE_KEY, ...input.key],
    enabled: input.isEnabled ?? true,
    networkMode: 'always',
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: (count, error) => error instanceof NoAnswerError || count < MOST_FAULTS,
    retryDelay: RETRY_MS,
    throwOnError: true,
    queryFn: async () => {
      const answer = await input.read(device);

      // the device went away, and the page connects to the next one by itself
      if (isNoAnswer(answer)) {
        throw new NoAnswerError();
      }

      return answer;
    },
  });
}

class NoAnswerError extends Error {
  override readonly name = 'NoAnswerError';
}

function isNoAnswer(answer: unknown): answer is NoAnswer {
  return isRecord(answer) && answer['kind'] === 'no-answer';
}
