import type { DeviceLink } from '@vers/device-contract';
import { match } from 'ts-pattern';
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

    const told = match(answer)
      .with({ kind: 'chosen' }, () => 'chosen' as const)
      .with({ kind: 'refused' }, (refused) => refused.reason)
      .with({ kind: 'no-answer' }, () => null)
      .exhaustive();

    if (told !== null) {
      options.onAnswer(told);
    }

    // it goes on with the other one, and only the player ends that
    if (told === 'chosen' || told === 'another-avatar-is-playing') {
      return;
    }

    await options.wait();
  }
}
