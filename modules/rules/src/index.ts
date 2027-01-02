import { buildEntries } from './avatar/index';
import { bindRule } from './bind-rule';
import type { ApplyInput, AvatarCore, Entries, EntryDraft, RuleAnswer, Sources } from './types';

export type * from './types';

export {
  buildEncounter,
  buildStageInput,
  createCore,
  pickLevel,
  readCore,
  readRecord,
} from './avatar/index';

export { createStage } from './create-stage';
export { rollDrops } from './roll-drops';

export function pickEntryRole(kind: string) {
  return findRule(kind)?.role ?? 'other';
}

export function collectFacts(core: AvatarCore, draft: EntryDraft) {
  return findRule(draft.kind)?.collectFacts(core, draft) ?? [];
}

export function collectReads(sources: Sources, core: AvatarCore, draft: EntryDraft) {
  return findRule(draft.kind)?.collectReads(sources, core, draft) ?? [];
}

export function completeDraft(input: ApplyInput, core: AvatarCore, draft: EntryDraft) {
  return findRule(draft.kind)?.completeDraft(input, core, draft) ?? draft;
}

export function applyEntry(input: ApplyInput, core: AvatarCore, draft: EntryDraft): RuleAnswer {
  return (
    findRule(draft.kind)?.applyEntry(input, core, draft) ?? { kind: 'refused', reason: 'malformed' }
  );
}

type BoundRule = ReturnType<typeof bindRule>;

function findRule(kind: string) {
  const entries = buildEntries();

  const table = {
    'open-stage': () => bindRule(entries['open-stage']()),
    'close-stage': () => bindRule(entries['close-stage']()),
    'end-run': () => bindRule(entries['end-run']()),
    wear: () => bindRule(entries.wear()),
    'choose-skill': () => bindRule(entries['choose-skill']()),
  } satisfies Record<keyof Entries, () => BoundRule>;

  return new Map<string, () => BoundRule>(Object.entries(table)).get(kind)?.();
}
