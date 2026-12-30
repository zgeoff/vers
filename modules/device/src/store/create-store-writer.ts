import { collectRows } from '../collect-rows';
import type { Answer, PlayStorage, StoreWriter } from '../types';
import { buildNumber } from './build-number';
import { buildStep } from './build-step';
import { AVATARS } from './constants';
import { updateGeneration } from './update-generation';
import { writeAvatar } from './write-avatar';

interface WriterOptions {
  readonly accountID: string;
  readonly isCurrent: () => boolean;
}

export function createStoreWriter(storage: PlayStorage, options: WriterOptions): StoreWriter {
  let number: number | null = null;
  let claiming: Promise<Answer> | undefined;

  const runClaim = async (): Promise<Answer> => {
    const claimed: { number: number | null } = { number: null };

    const step = buildStep([AVATARS], (draft, rows) => {
      for (const row of collectRows(rows, options.accountID)) {
        writeAvatar(draft, updateGeneration(draft, row));
      }

      claimed.number = buildNumber(draft);
      draft.meta = { ...draft.meta, writer: claimed.number };

      return true;
    });

    try {
      const isSaved = await storage.change(step, options.isCurrent);

      if (!isSaved) {
        return 'moved';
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
