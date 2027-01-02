import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { isJson } from '@vers/canonical-json';
import { buildEntry } from '@vers/chain';
import type { FightToReplay, SettledState } from '@vers/play/contract';
import * as rules from '@vers/rules';
import type { FactKey, RecordKey } from '@vers/rules';
import { hashReadFact } from '@vers/rules/contract';
import { buildChains } from '@vers/rules/fixtures';
import { createTrustingReplay } from './create-trusting-replay';

type Draft = Parameters<typeof rules.completeDraft>[2];

function setupTest() {
  const chain = buildChains().find((candidate) => candidate.name === 'gear-during-a-fight');

  assert.ok(chain);

  const facts = {
    read: (key: FactKey) =>
      chain.facts.find((fact) => fact.kind === key.kind && fact.id === key.id),
  };

  const fresh: SettledState = {
    avatarID: chain.avatarID,
    mapSeed: chain.mapSeed,
    core: null,
    entryID: null,
    openEntryID: null,
    records: [],
    xp: 0,
    level: 1,
  };

  // the entry that a device writes after a settled state
  const buildFight = (settled: SettledState, draft: Draft): FightToReplay => {
    const core = settled.core === null ? rules.createCore() : rules.readCore(settled.core);
    const role = rules.pickEntryRole(draft.kind);

    const context = {
      avatarID: chain.avatarID,
      mapSeed: chain.mapSeed,
      version: 1,
      content: chain.content,
      facts,
      stage: role === 'closes' && core.openStage ? rules.createStage(core.openStage.input) : null,
      records: {
        read: (key: RecordKey) =>
          settled.records.find((record) => JSON.stringify(record.key).includes(`"${key.id}"`))
            ?.value,
      },
    };

    context.stage?.advance(7_200_000);
    const completed = rules.completeDraft(context, core, draft);
    const answer = rules.applyEntry(context, core, completed);

    assert.ok(answer.kind === 'applied', JSON.stringify(answer));

    const next: unknown = answer.core;
    const pay: unknown = answer.pay;

    assert.ok(isJson(next) && isJson(pay));

    const named = rules.collectFacts(core, completed).flatMap((key) => facts.read(key) ?? []);

    const entry = buildEntry({
      ...completed,
      avatarID: chain.avatarID,
      historyID: 'history',
      role,
      stated: {
        pay,
        core: next,
        puts: answer.puts.map((put) => ({ key: { ...put.key }, value: put.value })),
      },
      version: 1,
      previousID: settled.entryID ?? 'history',
      playedMs: answer.playedMs,
      deviceAtMs: 1,
      facts: named.map((fact) => ({ id: `${fact.kind}:${fact.id}`, hash: hashReadFact(fact) })),
    });

    return {
      settled,
      rulesFile: { source: 'export {};', hash: 'file' },
      stageKey: new Uint8Array(32).fill(3),
      entry: {
        ...entry,
        steps: [],
        content: chain.content,
        nodes: named.filter((fact) => fact.kind === 'revealed-node'),
        gear: named.filter((fact) => fact.kind === 'wear'),
      },
    };
  };

  const replay = createTrustingReplay(() => Promise.resolve(rules));

  const prove = async (fight: FightToReplay) => {
    const proof = await replay.play(fight);

    assert.ok(proof.kind === 'proved', JSON.stringify(proof));

    return proof;
  };

  const [start, ...choices] = chain.drafts;
  const close = chain.drafts.find((draft) => draft.kind === 'close-stage');

  assert.ok(start && close);

  return { buildFight, chain, choices, close, fresh, prove, start };
}

test('it pays what the device stated, and rolls the drops with the stage key', async () => {
  const ctx = setupTest();

  const opened = await ctx.prove(ctx.buildFight(ctx.fresh, ctx.start));

  const fight = ctx.buildFight(opened.state, ctx.close);

  const closed = await ctx.prove(fight);
  const other = await ctx.prove({ ...fight, stageKey: new Uint8Array(32).fill(4) });

  const core = rules.readCore(fight.entry.stated.core);

  expect(closed).toStrictEqual({
    kind: 'proved',
    state: {
      avatarID: ctx.chain.avatarID,
      mapSeed: ctx.chain.mapSeed,
      entryID: fight.entry.id,
      openEntryID: null,
      core: fight.entry.stated.core,
      records: fight.entry.stated.puts,
      xp: core.xp,
      level: rules.pickLevel(core),
    },
    worn: [],
    figures: [{ name: 'fight/kills', subject: expect.any(String), amount: expect.any(Number) }],
    drops: expect.toSatisfyAll((drop: object) => 'kind' in drop),
  });

  expect(core.xp).toBePositive();
  expect(closed.drops).not.toBeEmpty();
  expect(other.drops).not.toStrictEqual(closed.drops);
});

test('it keeps the open stage and the latest build through the choices made during it', async () => {
  const ctx = setupTest();

  const opened = await ctx.prove(ctx.buildFight(ctx.fresh, ctx.start));

  let state = opened.state;

  for (const draft of ctx.choices.slice(0, 3)) {
    const chosen = await ctx.prove(ctx.buildFight(state, draft));

    state = chosen.state;
  }

  expect({
    openEntryID: state.openEntryID,
    records: state.records.map((record) => record.key),
  }).toStrictEqual({
    openEntryID: opened.state.entryID,
    records: [
      { kind: 'node', id: '0_0' },
      { kind: 'build', id: 'build' },
    ],
  });
});

test('it names what the avatar wore at the start of the fight that it pays', async () => {
  const ctx = setupTest();
  const worn = [];
  let state = ctx.fresh;

  for (const draft of ctx.chain.drafts) {
    const proof = await ctx.prove(ctx.buildFight(state, draft));

    state = proof.state;

    worn.push(proof.worn.map((item) => item.class));
  }

  expect(worn).toStrictEqual([[], [], [], [], [], [], ['sword', 'body-armour']]);
});

test.each([
  ['throws', () => Promise.reject(new Error('syntax'))],
  ['holds no rules', () => Promise.resolve({})],
])('it stops with a broken file when the rules file %s', async (_title, importRules) => {
  const ctx = setupTest();

  const proof = await createTrustingReplay(importRules).play(ctx.buildFight(ctx.fresh, ctx.start));

  expect(proof).toStrictEqual({ kind: 'stopped', reason: 'file-broken' });
});

test('it imports a rules file once for all its fights, and again after one that broke', async () => {
  const ctx = setupTest();
  const answers = [Promise.reject(new Error('once')), Promise.resolve(rules)];
  let imports = 0;

  const replay = createTrustingReplay(() => {
    const answer = answers[imports];

    imports++;

    assert.ok(answer);

    return answer;
  });

  const fight = ctx.buildFight(ctx.fresh, ctx.start);

  const broken = await replay.play(fight);
  const proved = await replay.play(fight);
  const again = await replay.play(fight);

  expect([broken.kind, proved.kind, again.kind, imports]).toStrictEqual([
    'stopped',
    'proved',
    'proved',
    2,
  ]);
});
