import { implement } from '@orpc/server';
import { contract } from '@vers/workshop-contract';
import { checkContent } from '../input/check-content';
import type { Drafts } from '../types';

const procedures = implement(contract).draft;

export function createDraftProcedures(drafts: Drafts) {
  const listNewest = async () => {
    const saved = await drafts.list();

    return saved.toSorted((left, right) => right.savedAtMs - left.savedAtMs);
  };

  const listNames = async () => {
    const saved = await listNewest();

    return saved.map((draft) => draft.name);
  };

  return {
    list: procedures.list.handler(() => listNewest()),
    read: procedures.read.handler(async (options) => {
      const content = await drafts.read(options.input.name);

      if (!content) {
        throw options.errors.DRAFT_UNKNOWN({ data: { drafts: await listNames() } });
      }

      return content;
    }),
    save: procedures.save.handler(async (options) => {
      const content = checkContent(options.input.content).document;

      const saved = await drafts.write(options.input.name, content);

      return { savedAtMs: saved.savedAtMs };
    }),
    remove: procedures.remove.handler(async (options) => {
      const name = options.input.name;

      const names = await listNames();

      if (!names.includes(name)) {
        throw options.errors.DRAFT_UNKNOWN({ data: { drafts: names } });
      }

      await drafts.remove(name);

      return { kind: 'removed' as const };
    }),
  };
}
