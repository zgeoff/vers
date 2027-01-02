import type { GameParts } from '../types';
import { pickRetryAnswer } from './pick-retry-answer';
import { readHeldAvatars } from './read-held-avatars';
import { readHolds } from './read-holds';
import type { Holds } from './types';
import { writeHoldEnd } from './write-hold-end';

interface Parts extends Pick<GameParts, 'clock' | 'file'> {
  readonly wake: (avatarID: string) => void;
}

export function createHolds(parts: Parts): Holds {
  return {
    list: () => Promise.resolve({ holds: readHeldAvatars(parts.file.read) }),
    retry: (input) => {
      const answer = parts.file.run((tx) => {
        const picked = pickRetryAnswer(readHolds(tx.all), input);

        if (picked.kind === 'retried') {
          for (const avatarID of picked.retried) {
            writeHoldEnd(tx, avatarID, parts.clock.now());
          }
        }

        return picked;
      });

      if (answer.kind === 'retried') {
        for (const avatarID of answer.retried) {
          parts.wake(avatarID);
        }
      }

      return Promise.resolve(answer);
    },
  };
}
