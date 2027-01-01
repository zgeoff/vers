import { isJson } from '@vers/canonical-json';
import { buildEntry, buildStep, hashFact } from '@vers/chain';
import type { Stated, Step } from '@vers/chain';
import { buildChain } from '@vers/chain/fixtures';
import { deriveStageKey } from '@vers/rolls';
import type { ApplyInput, RuleAnswer, Rules, SharedChain } from '../../types';

export function runReplay(rules: Rules, input: SharedChain) {
  const fixture = buildChain();
  const [tap, close] = input.drafts;

  if (
    !tap ||
    !close ||
    close.body === null ||
    typeof close.body !== 'object' ||
    !('atMs' in close.body) ||
    typeof close.body['atMs'] !== 'number'
  ) {
    throw new Error('Expected start and close');
  }

  const core = rules.readCore(input.from.core);

  const context: ApplyInput = {
    ...input,
    stage: null,
    records: {
      read: (key) =>
        input.from.puts.find(
          (put) =>
            put.key !== null &&
            typeof put.key === 'object' &&
            'id' in put.key &&
            put.key['id'] === key.id,
        )?.value,
    },
    facts: { read: (key) => input.facts.find((fact) => fact.id === key.id) },
  };

  const completed = rules.completeDraft(context, core, tap);
  const start = rules.applyEntry(context, core, completed);

  if (start.kind !== 'applied' || !start.core.openStage) {
    throw new Error('Expected an open stage');
  }

  const facts = rules.collectFacts(core, completed).map((key) => {
    const fact = context.facts.read(key);

    if (!fact) {
      throw new Error('Missing fact');
    }

    return { id: `${fact.kind}:${fact.id}`, hash: hashFact({ ...fact }) };
  });

  const opening = buildEntry({
    ...fixture.opening,
    ...completed,
    avatarID: input.avatarID,
    version: input.version,
    facts,
    playedMs: start.playedMs,
    stated: buildStated(start),
  });

  const stage = rules.createStage(start.core.openStage.input);
  const steps: Array<Step> = [];
  let previousID = opening.id;

  for (const step of stage.advance(
    Math.min(close.body['atMs'], start.core.openStage.input.maximumMs),
  )) {
    const link = buildStep({ ...step, openEntryID: opening.id, previousID });

    steps.push(link);

    previousID = link.id;
  }

  const body = { ...close.body, lastStepID: steps.length === 0 ? null : previousID };

  const records = {
    read: (key: Parameters<ApplyInput['records']['read']>[0]) =>
      start.puts.find((put) => put.key.id === key.id)?.value,
  };

  const answer = rules.applyEntry({ ...context, stage, records }, start.core, { ...close, body });

  if (answer.kind !== 'applied' || !answer.pay) {
    throw new Error('Expected a paid close');
  }

  const closing = buildEntry({
    ...fixture.closing,
    version: input.version,
    avatarID: input.avatarID,
    body,
    previousID: opening.id,
    playedMs: answer.playedMs,
    stated: buildStated(answer),
  });

  const stageKey = deriveStageKey(new Uint8Array(32).fill(1), input.avatarID, closing.id);

  const drops = rules.rollDrops({
    content: input.content,
    stageKey,
    entryID: closing.id,
    place: start.core.openStage.place,
    drops: answer.pay.drops,
    marks: answer.pay.marks,
  });

  return { opening, steps, closing, drops };
}

function buildStated(answer: Extract<RuleAnswer, { kind: 'applied' }>): Stated {
  const core = answer.core;
  const pay = answer.pay;
  const puts = answer.puts;

  if (!isJson(core) || !isJson(pay)) {
    throw new Error('Expected plain state');
  }

  return { core, pay, puts: puts.map((put) => ({ key: { ...put.key }, value: put.value })) };
}
