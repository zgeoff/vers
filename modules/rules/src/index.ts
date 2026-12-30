import { buildEntries } from './avatar/index';
import { bindRule } from './bind-rule';
import type { ApplyInput, AvatarCore, Entries, EntryDraft, RuleAnswer, Sources } from './types';

export { runFightSample as buildFightSample } from './run-fight-sample';
export type * from './types';
export { createCore, pickLevel, readCore, readRecord, buildStageInput } from './avatar/index';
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

function findRule(kind: string) {
  if (kind !== 'open-stage' && kind !== 'close-stage') {
    return null;
  }

  const entries = buildEntries();

  const table = {
    'open-stage': bindRule(entries['open-stage']),
    'close-stage': bindRule(entries['close-stage']),
  } satisfies Record<keyof Entries, ReturnType<typeof bindRule>>;

  return table[kind];
}
