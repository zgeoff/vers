import { isJson } from '@vers/canonical-json';
import type { DeviceRefusal } from '@vers/device-contract';
import type { RulesVersion } from '@vers/play/contract';
import type { ApplyInput, EntryDraft } from '@vers/rules';
import { hashReadFact, parseRecordKey } from '@vers/rules/contract';
import type { LinksWrite, PlayPorts, SavedAvatar } from '../types';
import { buildPlay } from './build-play';
import type { PlayTap } from './types';

interface DraftTurn {
  readonly ports: Pick<PlayPorts, 'rulesFiles' | 'store'>;
  readonly stopped: Promise<void>;
  readonly nowMs: number;
  readonly action: PlayTap | null;
}

interface DraftInput {
  readonly version: RulesVersion;
  readonly draft: EntryDraft;
  readonly stage: ApplyInput['stage'];
  readonly puts: LinksWrite['puts'];
}

export type Built =
  | { readonly kind: 'built'; readonly write: LinksWrite }
  | { readonly kind: 'refused'; readonly reason: DeviceRefusal };

// what an entry makes of the avatar by one version of the rules, before anything is saved
export async function applyDraft(
  turn: DraftTurn,
  avatar: SavedAvatar,
  entry: DraftInput,
): Promise<Built> {
  const version = entry.version;
  const draft = entry.draft;
  const stage = entry.stage;
  const puts = entry.puts;
  const store = turn.ports.store;
  const id = avatar.identity.avatarID;

  const content = await store.readContent(version.contentVersion);
  const loaded = await Promise.race([turn.ports.rulesFiles.load(version.number), turn.stopped]);

  if (!content || loaded?.kind !== 'loaded') {
    return { kind: 'refused', reason: 'needs-connection' };
  }

  const rules = loaded.rules;
  const core = avatar.play.core === null ? rules.createCore() : rules.readCore(avatar.play.core);

  if (
    draft.kind === 'open-stage' &&
    avatar.play.openStage &&
    turn.action &&
    'run' in turn.action &&
    core.openStage?.id !== turn.action.leavesStageID
  ) {
    return { kind: 'refused', reason: 'another-fight-is-open' };
  }

  const keys = rules.collectFacts(core, draft);

  const facts = await store.readFacts(id, keys);

  const sources = { content, facts, mapSeed: avatar.identity.mapSeed };
  const reads = rules.collectReads(sources, core, draft);

  const records = await store.readRecords(id, reads);

  const input: ApplyInput = {
    ...sources,
    stage,
    avatarID: id,
    version: version.number,
    records: {
      read: (key) => {
        const put = puts.find((candidate) => {
          const stored = parseRecordKey(candidate.key);

          return stored?.kind === key.kind && stored.id === key.id;
        });

        return put ? (put.value ?? undefined) : records.read(key);
      },
    },
  };

  const refs = [];

  for (const key of keys) {
    const fact = facts.read(key);

    if (!fact) {
      return { kind: 'refused', reason: 'needs-connection' };
    }

    refs.push({ id: `${key.kind}:${key.id}`, hash: hashReadFact(fact) });
  }

  const completed = rules.completeDraft(input, core, draft);
  const result = rules.applyEntry(input, core, completed);

  if (result.kind === 'refused') {
    return result;
  }

  const next = result.core;
  const pay = result.pay;

  if (!isJson(next) || !isJson(pay)) {
    throw new Error('Invalid rules result');
  }

  const stated = {
    core: next,
    pay,
    puts: result.puts.map((put) => ({ key: { ...put.key }, value: put.value })),
  };

  const write = buildPlay(
    avatar,
    {
      ...completed,
      playedMs: result.playedMs,
      role: rules.pickEntryRole(completed.kind),
      facts: refs,
      stated,
    },
    version,
    turn.nowMs,
  );

  if (write.play.openStage && next.openStage) {
    return {
      kind: 'built',
      write: {
        ...write,
        play: { ...write.play, openStage: { ...write.play.openStage, stageID: next.openStage.id } },
      },
    };
  }

  return { kind: 'built', write };
}
