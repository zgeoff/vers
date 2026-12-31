import { createContentProcedures } from './content/create-content-procedures';
import { createDraftProcedures } from './drafts/create-draft-procedures';
import { createFightProcedures } from './fights/create-fight-procedures';
import type { WorkshopParts } from './types';

export function createWorkshopRouter(parts: WorkshopParts) {
  return {
    fight: createFightProcedures(parts.code),
    draft: createDraftProcedures(parts.drafts),
    content: createContentProcedures(parts),
  };
}
