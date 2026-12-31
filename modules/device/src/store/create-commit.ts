import type { Answer, PlayStorage } from '../types';
import { buildStep } from './build-step';
import type { Commit, StoreWriter } from './types';

export function createCommit(storage: PlayStorage, writer: StoreWriter): Commit {
  return async (input, pickScope, decide) => {
    try {
      const copy = structuredClone(input);

      const claimed = await writer.claim();

      if (claimed !== 'saved') {
        return { kind: claimed === 'newer' ? 'cannot-save' : claimed };
      }

      const decided: { kind: Answer } = { kind: 'moved' };

      const step = buildStep(writer.playFormat, pickScope(copy), (draft, rows) => {
        decided.kind = writer.isNamed(draft.meta) ? decide(draft, rows, copy) : 'moved';

        return decided.kind === 'saved';
      });

      const isSaved = await storage.change(step, writer.isCurrent);

      return { kind: !isSaved && decided.kind === 'saved' ? 'moved' : decided.kind };
    } catch {
      return { kind: 'cannot-save' };
    }
  };
}
