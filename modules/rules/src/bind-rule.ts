import { isJson } from '@vers/canonical-json';
import { readRecord } from './avatar/index';
import { createStage } from './create-stage';
import type {
  ApplyInput,
  AvatarCore,
  EntryDraft,
  EntryRule,
  FactKey,
  RuleAnswer,
  RuleContext,
  Sources,
} from './types';

export function bindRule<Tap, Body extends Tap>(rule: EntryRule<Tap, Body>) {
  const collectFacts = (core: AvatarCore, draft: EntryDraft) => {
    const tap = rule.parseTap(draft.body);

    return tap === undefined ? [] : rule.collectFacts(core, tap);
  };

  const collectReads = (sources: Sources, core: AvatarCore, draft: EntryDraft) => {
    const tap = rule.parseTap(draft.body);

    if (tap === undefined) {
      return [];
    }

    const facts = buildFacts(sources, rule.collectFacts(core, tap));

    return rule.collectReads({ ...sources, facts }, core, tap);
  };

  const buildContext = (input: ApplyInput, core: AvatarCore, tap: Tap): RuleContext => {
    const facts = buildFacts(input, rule.collectFacts(core, tap));
    const reads = rule.collectReads({ ...input, facts }, core, tap);

    return {
      avatarID: input.avatarID,
      version: input.version,
      content: input.content,
      mapSeed: input.mapSeed,
      facts,
      records: {
        read(key) {
          if (!reads.some((read) => read.kind === key.kind && read.id === key.id)) {
            throw new Error('Undeclared record');
          }

          const stored = input.records.read(key);

          return stored === undefined ? undefined : readRecord(key, stored);
        },
      },
      playStage(stageInput, untilMs) {
        const current = input.stage?.readOutcome();

        if (
          current &&
          (current.atMs === untilMs || (current.end !== 'running' && current.atMs < untilMs))
        ) {
          return current;
        }

        const stage = createStage(stageInput);

        stage.advance(untilMs);

        return stage.readOutcome();
      },
    };
  };

  const completeDraft = (input: ApplyInput, core: AvatarCore, draft: EntryDraft): EntryDraft => {
    if (rule.parseBody(draft.body) !== undefined) {
      return draft;
    }

    const tap = rule.parseTap(draft.body);

    if (tap === undefined) {
      return draft;
    }

    const body = rule.completeBody(buildContext(input, core, tap), core, tap);

    if (!isJson(body)) {
      throw new Error('Expected a JSON body');
    }

    return { kind: draft.kind, body };
  };

  const applyEntry = (input: ApplyInput, core: AvatarCore, draft: EntryDraft): RuleAnswer => {
    const body = rule.parseBody(draft.body);

    if (body === undefined) {
      return { kind: 'refused', reason: 'malformed' };
    }

    return rule.apply(buildContext(input, core, body), core, body);
  };

  return { role: rule.role, collectFacts, collectReads, completeDraft, applyEntry };
}

function buildFacts(sources: Sources, keys: ReadonlyArray<FactKey>) {
  return {
    read(key: FactKey) {
      if (!keys.some((fact) => fact.kind === key.kind && fact.id === key.id)) {
        throw new Error('Undeclared fact');
      }

      return sources.facts.read(key);
    },
  };
}
