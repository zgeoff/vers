import { collectRows } from '../collect-rows';
import type { Claimed, PlayStorage } from '../types';
import { buildNumber } from './build-number';
import { buildStep } from './build-step';
import { ACCOUNTS, AVATARS } from './constants';
import { removePlay } from './remove-play';
import type { StoreWriter } from './types';
import { updateGeneration } from './update-generation';
import { writeAvatar } from './write-avatar';

interface WriterOptions {
  readonly playFormat: number;
  readonly accountID: string;
  readonly isCurrent: () => boolean;
}

export function createStoreWriter(storage: PlayStorage, options: WriterOptions): StoreWriter {
  let number: number | null = null;
  let claiming: Promise<Claimed> | undefined;

  const runClaim = async (): Promise<Claimed> => {
    const claimed = { number: 0, isNewer: false };

    const step = buildStep(options.playFormat, [ACCOUNTS, AVATARS], (draft, rows) => {
      if (draft.meta.playFormat > options.playFormat) {
        claimed.isNewer = true;

        return false;
      }

      if (draft.meta.playFormat === options.playFormat) {
        for (const row of collectRows(rows, options.accountID)) {
          writeAvatar(draft, updateGeneration(draft, row));
        }
      } else {
        removePlay(draft, rows, options.playFormat);
      }

      claimed.number = buildNumber(draft);
      draft.meta = { ...draft.meta, writer: claimed.number };

      return true;
    });

    try {
      const isSaved = await storage.change(step, options.isCurrent);

      if (!isSaved) {
        return claimed.isNewer ? 'newer' : 'moved';
      }

      number = claimed.number;

      return 'saved';
    } catch {
      claiming = undefined;

      return 'cannot-save';
    }
  };

  claiming = runClaim();

  return {
    isBound: true,
    playFormat: options.playFormat,
    claim: () => {
      claiming ??= runClaim();

      return claiming;
    },
    waitForClaim: async () => {
      await claiming;
    },
    isCurrent: options.isCurrent,
    isNamed: (meta) => number !== null && meta.writer === number,
    owns: (accountID) => accountID === options.accountID,
  };
}
