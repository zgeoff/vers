import { buildEntry, buildStep } from '@vers/chain';
import type { Stated, Step } from '@vers/chain';
import type { Difference } from '@vers/play/contract';
import type { SentProof } from '@vers/replay-contract';
import type { FactKey, RecordKey, Rules } from '@vers/rules';
import { hashReadFact, isContentDocument, isWearFact, parseRecordKey } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { readReplayRules } from './read-replay-rules';
import type { Fight, ReplayCalls } from './types';

export function createFightPlayer(
  importRules: (source: string) => Promise<unknown>,
): ReplayCalls['play'] {
  return async (fight) => {
    let rules: Rules;

    try {
      rules = await readReplayRules(fight.rulesFile, importRules);
    } catch (error) {
      console.error('Rules file refused', fight.rulesFile.hash, error);

      return { kind: 'stopped', reason: 'file-broken' };
    }

    return proveEntry(rules, fight);
  };
}

function proveEntry(rules: Rules, fight: Fight): SentProof {
  const settled = fight.settled;
  const entry = fight.entry;
  const content = entry.content;

  invariant(isContentDocument(content));

  const stageKey = fight.stageKey;
  const avatarID = settled.avatarID;
  const mapSeed = settled.mapSeed;
  const core = settled.core === null ? rules.createCore() : rules.readCore(settled.core);
  const role = rules.pickEntryRole(entry.kind);

  // a node ID never equals the ID of the build record
  const records = new Map<string, { readonly key: RecordKey; readonly value: Stated['core'] }>();

  for (const put of settled.records) {
    const key = parseRecordKey(put.key);
    const value = put.value;

    if (!key || records.has(key.id)) {
      throw new Error('Invalid settled record');
    }

    if (value !== null) {
      records.set(key.id, { key, value: rules.readRecord(key, value) });
    }
  }

  const known = [...entry.nodes, ...entry.gear.filter((fact) => isWearFact(fact))];

  const facts = {
    read: (key: FactKey) => known.find((fact) => fact.id === key.id && fact.kind === key.kind),
  };

  const body = entry.body;
  const active = role === 'closes' ? core.openStage : null;
  const openEntryID = settled.openEntryID;
  const stage = active ? rules.createStage(active.input) : null;
  const steps: Array<Step> = [];

  if (
    stage &&
    active &&
    openEntryID !== null &&
    body !== null &&
    typeof body === 'object' &&
    'atMs' in body &&
    typeof body['atMs'] === 'number' &&
    Number.isSafeInteger(body['atMs']) &&
    body['atMs'] >= 0
  ) {
    let previousID = openEntryID;

    for (const step of stage.advance(Math.min(body['atMs'], active.input.maximumMs))) {
      const link = buildStep({ ...step, openEntryID, previousID });

      steps.push(link);

      previousID = link.id;
    }
  }

  const answer = rules.applyEntry(
    {
      avatarID,
      mapSeed,
      version: entry.version,
      content,
      facts,
      records: { read: (key) => records.get(key.id)?.value },
      stage,
    },
    core,
    entry,
  );

  if (answer.kind === 'refused') {
    return {
      kind: 'differs',
      differences: [{ path: 'refused', proved: answer.reason, sent: null }],
    };
  }

  const differences: Array<Difference> = [];

  const compare = (path: string, proved: Difference['proved'], sent: Difference['sent']) => {
    if (proved !== sent) {
      differences.push({ path, proved, sent });
    }
  };

  compare('avatarID', avatarID, entry.avatarID);
  compare('previousID', settled.entryID ?? entry.historyID, entry.previousID);
  compare('role', role, entry.role);
  compare('playedMs', answer.playedMs, entry.playedMs);

  const references = rules.collectFacts(core, entry).map((key) => {
    const fact = facts.read(key);

    if (!fact) {
      throw new Error('Missing required fact after accepted entry');
    }

    return { id: `${key.kind}:${key.id}`, hash: hashReadFact(fact) };
  });

  if (role === 'closes') {
    compare('steps.length', steps.length, entry.steps.length);

    for (const [index, step] of steps.entries()) {
      for (const field of ['atMs', 'result', 'openEntryID', 'previousID', 'id'] as const) {
        compare(`steps.${index}.${field}`, step[field], entry.steps[index]?.[field] ?? null);
      }
    }

    const last =
      body !== null && typeof body === 'object' && 'lastStepID' in body ? body['lastStepID'] : null;

    compare('body.lastStepID', steps.at(-1)?.id ?? null, last);
  }

  const pay = answer.pay;
  const savedPay: unknown = pay;

  if (!isJson(answer.core) || !isJson(savedPay)) {
    throw new Error('Invalid rules result');
  }

  const stated = {
    core: answer.core,
    pay: savedPay,
    puts: answer.puts.map((put) => ({ key: { ...put.key }, value: put.value })),
  };

  const rebuilt = buildEntry({
    ...entry,
    stated,
    facts: references,
    role,
    playedMs: answer.playedMs,
  });

  compare('facts.length', rebuilt.facts.length, entry.facts.length);
  compare('known.length', rebuilt.facts.length, entry.nodes.length + entry.gear.length);

  for (const [index, ref] of rebuilt.facts.entries()) {
    compare(`facts.${index}.id`, ref.id, entry.facts[index]?.id ?? null);
    compare(`facts.${index}.hash`, ref.hash, entry.facts[index]?.hash ?? null);
  }

  compare('result', rebuilt.result, entry.result);
  compare('id', rebuilt.id, entry.id);

  if (differences.length > 0) {
    return { kind: 'differs', differences };
  }

  if (pay && (!stageKey || stageKey.length !== 32)) {
    return { kind: 'stopped', reason: 'crashed' };
  }

  for (const put of answer.puts) {
    const key = put.key;
    const value = put.value;

    if (value === null) {
      records.delete(key.id);
    } else {
      records.set(key.id, { key, value });
    }
  }

  return {
    kind: 'proved',
    state: {
      avatarID,
      mapSeed,
      entryID: rebuilt.id,
      openEntryID: match(role)
        .with('opens', () => rebuilt.id)
        .with('closes', () => null)
        .with('other', () => openEntryID)
        .exhaustive(),
      core: stated.core,
      xp: answer.core.xp,
      level: rules.pickLevel(answer.core),
      records: Array.from(records.values(), (record) => ({
        key: { ...record.key },
        value: record.value,
      })),
    },
    worn: active?.worn ?? [],
    figures: pay?.figures ?? [],
    drops:
      pay && active && stageKey
        ? rules.rollDrops({
            content,
            stageKey,
            entryID: rebuilt.id,
            place: active.place,
            drops: pay.drops,
            marks: pay.marks,
          })
        : [],
  };
}

function isJson(value: unknown): value is Stated['core'] {
  return (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    Number.isSafeInteger(value) ||
    (typeof value === 'object' && Object.values(value).every((part) => isJson(part)))
  );
}
