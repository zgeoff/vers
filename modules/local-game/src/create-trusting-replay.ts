import type {
  FightToReplay,
  GameParts,
  Proof,
  RulesSource,
  SettledState,
} from '@vers/play/contract';
import type { Rules } from '@vers/rules';
import { isRules, parseRecordKey } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { payShape } from './pay-shape';

type ImportRules = (source: string) => Promise<unknown>;

// Takes the device's word for how a fight went, because the player owns both sides of the save. It
// rolls the drops, which the device never learns before they are paid.
export function createTrustingReplay(importRules: ImportRules): GameParts['replay'] {
  const loaded = new Map<string, Promise<Rules | null>>();

  const loadRules = (file: RulesSource) => {
    const known = loaded.get(file.hash);

    if (known) {
      return known;
    }

    const loading = readRules(importRules, file.source);

    loaded.set(file.hash, loading);

    return loading;
  };

  return {
    fightsAtOnce: 1,
    play: async (fight) => {
      const rules = await loadRules(fight.rulesFile);

      if (!rules) {
        loaded.delete(fight.rulesFile.hash);

        return { kind: 'stopped', reason: 'file-broken' };
      }

      return resolveProof(rules, fight);
    },

    // the build that made the app already played them
    playChains: () => Promise.resolve({ kind: 'match' }),
  };
}

async function readRules(importRules: ImportRules, source: string) {
  try {
    const rules = await importRules(source);

    return isRules(rules) ? rules : null;
  } catch {
    return null;
  }
}

function resolveProof(rules: Rules, fight: FightToReplay): Proof {
  const entry = fight.entry;
  const settled = fight.settled;
  const stated = entry.stated;
  const core = rules.readCore(stated.core);
  const pay = payShape.nullable().parse(stated.pay);

  const active =
    entry.role === 'closes' && settled.core !== null
      ? rules.readCore(settled.core).openStage
      : null;

  const state: SettledState = {
    avatarID: settled.avatarID,
    mapSeed: settled.mapSeed,
    entryID: entry.id,
    openEntryID: match(entry.role)
      .with('opens', () => entry.id)
      .with('closes', () => null)
      .with('other', () => settled.openEntryID)
      .exhaustive(),
    core: stated.core,
    records: mergeRecords(settled.records, stated.puts),
    xp: core.xp,
    level: rules.pickLevel(core),
  };

  if (!pay) {
    return { kind: 'proved', state, figures: [], drops: [], worn: active?.worn ?? [] };
  }

  invariant(active && fight.stageKey, 'A fight pays only with its stage and its key');

  return {
    kind: 'proved',
    state,
    figures: pay.figures,
    worn: active.worn,
    drops: rules.rollDrops({
      content: entry.content,
      stageKey: fight.stageKey,
      entryID: entry.id,
      place: active.place,
      drops: pay.drops,
      marks: pay.marks,
    }),
  };
}

function mergeRecords(
  records: SettledState['records'],
  puts: SettledState['records'],
): SettledState['records'] {
  const merged = new Map<string, SettledState['records'][number]>();

  for (const put of [...records, ...puts]) {
    const key = parseRecordKey(put.key);

    invariant(key, 'A saved record has a key that the rules know');

    if (put.value === null) {
      merged.delete(key.id);
    } else {
      merged.set(key.id, put);
    }
  }

  return [...merged.values()];
}
