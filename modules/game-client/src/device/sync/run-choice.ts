import type { DeviceLink } from '@vers/device-contract';
import type { DeviceRefusal } from '../types';

interface ChoiceOptions {
  readonly device: Pick<DeviceLink, 'chooseAvatar'>;
  readonly avatarID: string;
  readonly onAnswer: (answer: DeviceRefusal | 'chosen') => void;
  readonly wait: () => Promise<void>;
  readonly signal: AbortSignal;
}

// Tells the device which avatar the player had chosen, until it plays that one. A device that has
// just started may still be signing in, and a new one may have to wait for a connection.
export async function runChoice(options: ChoiceOptions): Promise<void> {
  while (!options.signal.aborted) {
    const answer = await options.device.chooseAvatar({ avatarID: options.avatarID });

    if (options.signal.aborted) {
      return;
    }

    if (answer.kind === 'chosen') {
      options.onAnswer('chosen');

      return;
    }

    if (answer.kind === 'refused') {
      options.onAnswer(answer.reason);

      // it goes on with the other one, and only the player ends that
      if (answer.reason === 'another-avatar-is-playing') {
        return;
      }
    }

    await options.wait();
  }
}
