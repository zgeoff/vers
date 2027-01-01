import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { isJson } from '@vers/canonical-json';
import { buildEntry, buildStep } from '@vers/chain';
import type { Stated, Step } from '@vers/chain';
import * as rules from '@vers/rules';
import type { FactKey, RecordKey } from '@vers/rules';
import { hashReadFact } from '@vers/rules/contract';
import { buildChains } from '@vers/rules/fixtures';
import { createFightPlayer } from './create-fight-player';
import type { Fight } from './types';

type Draft = Readonly<{ kind: string; body: Stated['core'] }>;

function setupTest() {
  const chain = buildChains().find((candidate) => candidate.name === 'gear-during-a-fight');

  assert.ok(chain);

  const source = 'export {};';

  const hash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

  const play = createFightPlayer(() => Promise.resolve(rules));
  const avatarID = chain.avatarID;
  const historyID = 'history';

  const facts = {
    read: (key: FactKey) =>
      chain.facts.find((fact) => fact.kind === key.kind && fact.id === key.id),
  };

  const [, sword, vest] = chain.facts;

  assert.ok(sword?.kind === 'wear' && vest?.kind === 'wear');

  const fresh: Fight['settled'] = {
    avatarID,
    mapSeed: chain.mapSeed,
    core: null,
    entryID: null,
    openEntryID: null,
    records: [],
    xp: 0,
    level: 1,
  };

  // the entry that a device writes after a settled state
  const buildFight = (settled: Fight['settled'], draft: Draft): Fight => {
    const core = settled.core === null ? rules.createCore() : rules.readCore(settled.core);
    const role = rules.pickEntryRole(draft.kind);
    const stage = core.openStage && rules.createStage(core.openStage.input);
    const steps: Array<Step> = [];
    const body = draft.body;

    if (role === 'closes' && stage && settled.openEntryID !== null) {
      for (const frame of stage.advance(7_200_000)) {
        const openEntryID = settled.openEntryID;
        const previousID = steps.at(-1)?.id ?? openEntryID;

        steps.push(buildStep({ ...frame, openEntryID, previousID }));
      }
    }

    const lastStep = { lastStepID: steps.at(-1)?.id ?? null };

    const sent =
      role === 'closes' && body !== null && typeof body === 'object'
        ? {
            ...draft,
            body: Object.fromEntries([...Object.entries(body), ...Object.entries(lastStep)]),
          }
        : draft;

    const context = {
      avatarID,
      mapSeed: chain.mapSeed,
      version: 1,
      content: chain.content,
      facts,
      stage,
      records: {
        read: (key: RecordKey) =>
          settled.records.find((record) => JSON.stringify(record.key).includes(`"${key.id}"`))
            ?.value,
      },
    };

    const keys = rules.collectFacts(core, sent);
    const completed = rules.completeDraft(context, core, sent);
    const answer = rules.applyEntry(context, core, completed);

    assert.ok(answer.kind === 'applied');

    const next: unknown = answer.core;
    const pay: unknown = answer.pay;

    assert.ok(isJson(next) && isJson(pay));

    const stated = {
      pay,
      core: next,
      puts: answer.puts.map((put) => ({ key: { ...put.key }, value: put.value })),
    };

    const named = keys.flatMap((key) => facts.read(key) ?? []);

    const entry = buildEntry({
      ...completed,
      avatarID,
      historyID,
      role,
      stated,
      version: 1,
      previousID: settled.entryID ?? historyID,
      playedMs: answer.playedMs,
      deviceAtMs: 1,
      facts: named.map((fact) => ({ id: `${fact.kind}:${fact.id}`, hash: hashReadFact(fact) })),
    });

    return {
      settled,
      rulesFile: { source, hash },
      stageKey: new Uint8Array(32),
      entry: {
        ...entry,
        steps,
        content: chain.content,
        nodes: named.filter((fact) => fact.kind === 'revealed-node'),
        gear: named.filter((fact) => fact.kind === 'wear'),
      },
    };
  };

  const prove = async (settled: Fight['settled'], drafts: ReadonlyArray<Draft>) => {
    const proofs = [];
    let state = settled;

    for (const draft of drafts) {
      const proof = await play(buildFight(state, draft));

      assert.ok(proof.kind === 'proved', JSON.stringify(proof));
      proofs.push(proof);

      state = proof.state;
    }

    return { proofs, state };
  };

  return { buildFight, chain, fresh, play, prove, sword, vest };
}

test('it proves what an avatar wore at the start of each stage, past the choices made during one', async () => {
  const ctx = setupTest();

  const proved = await ctx.prove(ctx.fresh, ctx.chain.drafts);

  expect(proved.proofs.map((proof) => proof.worn)).toStrictEqual([
    [],
    [],
    [],
    [],
    [],
    [],
    [
      { itemID: ctx.sword.id, class: 'sword' },
      { itemID: ctx.vest.id, class: 'body-armour' },
    ],
  ]);
});

test('it keeps the open stage and the new build through a choice', async () => {
  const ctx = setupTest();

  const opened = await ctx.prove(ctx.fresh, ctx.chain.drafts.slice(0, 1));
  const chosen = await ctx.prove(opened.state, ctx.chain.drafts.slice(1, 4));

  expect({
    openEntryID: chosen.state.openEntryID,
    build: chosen.state.records.find((record) => JSON.stringify(record.key).includes('"build"')),
  }).toStrictEqual({
    openEntryID: opened.state.entryID,
    build: {
      key: { kind: 'build', id: 'build' },
      value: {
        shape: 6,
        worn: { weapon: ctx.sword.id, 'body-armour': ctx.vest.id },
        skillID: 'heavy-swing',
      },
    },
  });
});

test('it differs when the game holds another fact for the right that an entry names', async () => {
  const ctx = setupTest();
  const [, wear] = ctx.chain.drafts;

  assert.ok(wear);

  const fight = ctx.buildFight(ctx.fresh, wear);
  const stronger = { ...ctx.sword, lines: [{ stat: 'fight/damage', amount: 90_000 }] };

  const proof = await ctx.play({ ...fight, entry: { ...fight.entry, gear: [stronger] } });

  expect(proof).toStrictEqual({
    kind: 'differs',
    differences: expect.arrayContaining([
      {
        path: 'facts.0.hash',
        proved: hashReadFact(stronger),
        sent: hashReadFact(ctx.sword),
      },
    ]),
  });
});

test('it differs when a start leaves out an item that the avatar wears', async () => {
  const ctx = setupTest();
  const [bareStart, ...choices] = ctx.chain.drafts;

  assert.ok(bareStart);

  const worn = await ctx.prove(ctx.fresh, choices.slice(0, 2));

  const bare = ctx.buildFight(ctx.fresh, bareStart);

  const proof = await ctx.play({ ...bare, settled: worn.state });

  expect(proof).toStrictEqual({
    kind: 'differs',
    differences: [{ path: 'refused', proved: 'build-differs', sent: null }],
  });
});
