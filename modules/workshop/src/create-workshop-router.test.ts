import { expect, test } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { unbuilt } from '@vers/caller';
import * as rules from '@vers/rules';
import type { RulesFile } from '@vers/rules';
import invariant from 'tiny-invariant';
import { createWorkshopRouter } from './create-workshop-router';
import { checkContent } from './input/check-content';
import { buildWoodsContent } from './test-utils/build-woods-content';
import { createMemoryContent } from './test-utils/create-memory-content';
import { createMemoryDrafts } from './test-utils/create-memory-drafts';

function setupTest() {
  const content = { ...checkContent(buildWoodsContent()).document };
  const memory = createMemoryContent(content);
  const liveMemory = createMemoryContent(content);

  const notes = new Array<string>();

  const ownRules: Partial<RulesFile> = {};
  const loads = { asked: new Array<string>(), during: () => {}, ownRules };

  const client = createRouterClient(
    createWorkshopRouter({
      code: { commit: null, rulesHash: 'a'.repeat(64) },
      drafts: createMemoryDrafts(),
      game: { name: 'the test game', content: memory.store, readRulesFile: unbuilt },
      liveGame: { name: 'the live game', content: liveMemory.store, readRulesFile: unbuilt },
      writeNote: (text) => {
        notes.push(text);
      },
      readFileHash: () => Promise.resolve('working-copy'),
      loadRulesFile: (hash) => {
        loads.asked.push(hash);
        loads.during();

        return Promise.resolve({ ...rules, ...loads.ownRules });
      },
    }),
  );

  const buildWolf = (changes: Record<string, unknown>) => ({
    ...content,
    encounter: {
      ...content.encounter,
      archetypes: content.encounter.archetypes.map((wolf) => ({ ...wolf, ...changes })),
    },
  });

  return {
    client,
    content,
    buildWolf,
    store: memory.store,
    notes,
    releaseRules: memory.releaseRules,
    loads,
  };
}

test('it opens the draft that was saved, and lists the newest first', async () => {
  const ctx = setupTest();
  const harder = ctx.buildWolf({ baseLife: 40 });

  await ctx.client.draft.save({ name: 'harder-wolves', content: harder });
  await ctx.client.draft.save({ name: 'same-wolves', content: ctx.content });

  const listed = await ctx.client.draft.list();
  const read = await ctx.client.draft.read({ name: 'harder-wolves' });

  expect(listed.map((draft) => draft.name)).toStrictEqual(['same-wolves', 'harder-wolves']);
  expect(read).toStrictEqual(harder);
});

test('it removes a draft, then names the ones left for a name with none', async () => {
  const ctx = setupTest();

  await ctx.client.draft.save({ name: 'one', content: ctx.content });
  await ctx.client.draft.save({ name: 'two', content: ctx.content });
  await ctx.client.draft.remove({ name: 'one' });

  const refusal = { code: 'DRAFT_UNKNOWN', data: { drafts: ['two'] } };

  await expect(ctx.client.draft.read({ name: 'one' })).rejects.toMatchObject(refusal);
  await expect(ctx.client.draft.remove({ name: 'one' })).rejects.toMatchObject(refusal);
});

test('it saves no draft with a number that no fight can use', async () => {
  const ctx = setupTest();
  const content = ctx.buildWolf({ baseLife: 0 });

  await expect(ctx.client.draft.save({ name: 'broken', content })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });

  const listed = await ctx.client.draft.list();

  expect(listed).toStrictEqual([]);
});

test('it lists the enemies of each pool and the other pools that share them', async () => {
  const ctx = setupTest();
  const [woodsPool] = ctx.content.encounter.pools;
  const [wolf] = ctx.content.encounter.archetypes;
  const encounter = { ...ctx.content.encounter, pools: [woodsPool, { ...woodsPool, id: 'den' }] };

  const shown = await ctx.client.content.show({ content: { ...ctx.content, encounter } });

  expect(shown).toStrictEqual({
    activities: ['map-fight', 'map-holdout'],
    pools: [
      {
        id: 'woods',
        enemies: [{ enemy: { ...wolf, id: 'wolf', name: 'Wolf' }, weight: 1, alsoIn: ['den'] }],
      },
      {
        id: 'den',
        enemies: [{ enemy: { ...wolf, id: 'wolf', name: 'Wolf' }, weight: 1, alsoIn: ['woods'] }],
      },
    ],
    slots: expect.toBeArrayOfSize(2),
  });
});

test('it lists the items that each slot takes, with the affixes that fit them', async () => {
  const ctx = setupTest();

  const shown = await ctx.client.content.show({ content: ctx.content });

  expect(shown.slots).toStrictEqual([
    {
      id: 'weapon',
      title: 'Weapon',
      items: [
        {
          name: 'rusty-sword',
          title: 'Rusty sword',
          mostAffixes: 2,
          affixes: [
            { name: 'keen', title: 'Keen' },
            { name: 'sturdy', title: 'Sturdy' },
          ],
        },
      ],
    },
    {
      id: 'body-armour',
      title: 'Body armour',
      items: [
        {
          name: 'leather-vest',
          title: 'Leather vest',
          mostAffixes: 2,
          affixes: [{ name: 'sturdy', title: 'Sturdy' }],
        },
      ],
    },
  ]);
});

test('it checks the live content with no failures and no change in wins', async () => {
  const ctx = setupTest();

  const answer = await ctx.client.content.check({ content: ctx.content });

  const places = answer.places.map((place) => place.where);

  expect(answer).toStrictEqual({
    game: 'the test game',
    rulesHash: 'working-copy',
    isLive: false,
    failures: [],
    places: answer.places.map((place) => ({
      where: place.where,
      live: place.checked,
      checked: expect.objectContaining({ wonPercent: expect.any(Object) }),
      wonChange: expect.objectContaining({ value: 0 }),
    })),
  });

  expect(places).toIncludeSameMembers(
    ['map-fight', 'map-holdout'].flatMap((activity) =>
      [1, 100].map((difficulty) => ({ activity, stage: 1, pool: 'woods', difficulty })),
    ),
  );
});

test('it shows no live figures where these rules refuse the live content', async () => {
  const ctx = setupTest();

  ctx.loads.ownRules = {
    applyEntry: (input, core, draft) =>
      input.content.drops.length > 0
        ? { kind: 'refused', reason: 'malformed' }
        : rules.applyEntry(input, core, draft),
  };

  const answer = await ctx.client.content.check({ content: { ...ctx.content, drops: [] } });

  expect(answer.failures).toStrictEqual([]);

  expect(answer.places.map((place) => [place.live, place.checked])).toStrictEqual(
    Array.from({ length: 4 }, () => [null, expect.any(Object)]),
  );
});

test('it plays the same fights in a check as the fight commands do', async () => {
  const ctx = setupTest();

  const answer = await ctx.client.content.check({ content: ctx.content });

  const play = await ctx.client.fight.play({
    content: ctx.content,
    build: { level: 1 },
    pool: 'woods',
    activity: 'map-fight',
    difficulty: 1,
    fights: 200,
  });

  const place = answer.places.find(
    (entry) => entry.where.activity === 'map-fight' && entry.where.difficulty === 1,
  );

  expect(place?.checked).toStrictEqual(play.figures);
});

test('it puts the place whose wins moved most first', async () => {
  const ctx = setupTest();

  const answer = await ctx.client.content.check({ content: ctx.buildWolf({ baseLife: 30 }) });

  const changes = answer.places.map((place) => Math.abs(place.wonChange?.value ?? 0));

  expect(changes).toStrictEqual(changes.toSorted((left, right) => right - left));
  expect(changes[0]).toBeGreaterThan(10);
});

test('it fails a place whose fights reach the longest time, and shows no figures there', async () => {
  const ctx = setupTest();

  const short = {
    id: 'short',
    title: 'Short',
    startCostMs: 0,
    maximumMs: 10,
    stages: [{ kind: 'waves', waveCountMin: 1, waveCountMax: 5, waveSizeMin: 1, waveSizeMax: 4 }],
  };

  const content = { ...ctx.content, activities: [...ctx.content.activities, short] };

  const answer = await ctx.client.content.check({ content });

  const where = { activity: 'short', stage: 1, pool: 'woods', difficulty: 1 };

  expect(answer.failures).toContainEqual({
    where,
    reason: 'Fight 0 reaches the longest time a fight may have',
  });

  expect(answer.places).toContainEqual({ where, live: null, checked: null, wonChange: null });
});

test('it lists the failed places in the order of the content, whatever failed in each', async () => {
  const ctx = setupTest();

  // only the fights behind the figures call this from outside the rules
  ctx.loads.ownRules = {
    buildEncounter: () => {
      throw new Error('no encounter');
    },
  };

  const short = {
    id: 'short',
    title: 'Short',
    startCostMs: 0,
    maximumMs: 10,
    stages: [{ kind: 'waves', waveCountMin: 1, waveCountMax: 5, waveSizeMin: 1, waveSizeMax: 4 }],
  };

  const content = { ...ctx.content, activities: [...ctx.content.activities, short] };

  const answer = await ctx.client.content.check({ content });

  expect(answer.failures.map((failure) => failure.where?.activity)).toStrictEqual([
    'map-fight',
    'map-fight',
    'map-holdout',
    'map-holdout',
    'short',
    'short',
  ]);
});

test('it fails content that has no activities', async () => {
  const ctx = setupTest();

  const answer = await ctx.client.content.check({ content: { ...ctx.content, activities: [] } });

  expect(answer.failures).toStrictEqual([
    { where: null, reason: expect.stringContaining('no activities') },
  ]);
});

test('it fails content that changes whether a live thing trades', async () => {
  const ctx = setupTest();
  const counted = ctx.content.counted.map((thing) => ({ ...thing, trades: !thing.trades }));

  const answer = await ctx.client.content.check({
    content: { ...ctx.content, counted, drops: [] },
  });

  expect(answer).toMatchObject({
    failures: [{ where: null, reason: expect.stringContaining('trades') }],
    places: [],
  });
});

test('it fails content that brings back a removed thing with a different trade rule', async () => {
  const ctx = setupTest();

  await ctx.store.publishContent({ ...ctx.content, counted: [], drops: [] }, 1);

  const counted = ctx.content.counted.map((thing) => ({ ...thing, trades: !thing.trades }));
  const content = { ...ctx.content, contentVersion: '2', counted, drops: [] };

  await expect(ctx.client.content.publish({ content })).rejects.toMatchObject({
    code: 'CONTENT_BROKEN',
    data: { failures: [{ where: null, reason: expect.stringContaining('trades') }] },
  });
});

test('it publishes content on the rules that players have, then pulls it', async () => {
  const ctx = setupTest();
  const harder = ctx.buildWolf({ baseLife: 16 });

  const published = await ctx.client.content.publish({ content: harder });
  const pulled = await ctx.client.content.pull({});

  expect(published).toStrictEqual({ game: 'the test game', version: '2' });
  expect(ctx.loads.asked).toStrictEqual(['released']);
  expect(pulled).toStrictEqual({ ...harder, contentVersion: '2' });
});

test('it plays only the new content before a publish', async () => {
  const ctx = setupTest();

  const played = new Set<number | undefined>();

  ctx.loads.ownRules = {
    applyEntry: (input, core, draft) => {
      played.add(input.content.encounter.archetypes[0]?.baseLife);

      return rules.applyEntry(input, core, draft);
    },
  };

  const harder = ctx.buildWolf({ baseLife: 16 });
  const content = { ...harder, activities: harder.activities.slice(0, 1) };

  await ctx.client.content.publish({ content });

  expect(played).toStrictEqual(new Set([16]));
});

test('it names the live game in a check that asks for it', async () => {
  const ctx = setupTest();

  const checked = await ctx.client.content.check({
    content: { ...ctx.content, activities: [] },
    live: true,
  });

  expect(checked.game).toBe('the live game');
});

test('it publishes to the live game only when a call asks for it, and names it', async () => {
  const ctx = setupTest();

  const published = await ctx.client.content.publish({
    content: ctx.buildWolf({ baseLife: 16 }),
    live: true,
  });

  const live = await ctx.client.content.status({ live: true });
  const other = await ctx.client.content.status({});

  expect(published).toStrictEqual({ game: 'the live game', version: '2' });
  expect(live).toStrictEqual({ game: 'the live game', contentVersion: '2' });
  expect(other).toStrictEqual({ game: 'the test game', contentVersion: '1' });
});

test('it notes the game that it reaches, for a refusal too', async () => {
  const ctx = setupTest();

  await ctx.client.content.pull({});

  await expect(ctx.client.content.pull({ contentVersion: '7', live: true })).rejects.toMatchObject({
    code: 'VERSION_UNKNOWN',
  });

  expect(ctx.notes).toStrictEqual(['Reaching the test game.\n', 'Reaching the live game.\n']);
});

test('it pulls an older version that a publish accepts', async () => {
  const ctx = setupTest();

  await ctx.store.publishContent(ctx.buildWolf({ baseLife: 16 }), 1);

  const older = await ctx.client.content.pull({ contentVersion: '1' });
  const published = await ctx.client.content.publish({ content: older });

  expect(older).toStrictEqual({ ...ctx.content, contentVersion: '2' });
  expect(published).toStrictEqual({ game: 'the test game', version: '3' });
});

test('it refuses to pull a version that was never published', async () => {
  const ctx = setupTest();

  await expect(ctx.client.content.pull({ contentVersion: '7' })).rejects.toMatchObject({
    code: 'VERSION_UNKNOWN',
    data: { live: '1' },
  });
});

test('it refuses to publish over content that went live after the pull', async () => {
  const ctx = setupTest();

  await ctx.store.publishContent(ctx.buildWolf({ baseLife: 16 }), 1);

  await expect(ctx.client.content.publish({ content: ctx.content })).rejects.toMatchObject({
    code: 'CONTENT_STALE',
    data: { version: '1', live: '2' },
  });
});

test('it refuses to publish when new rules go live during the check', async () => {
  const ctx = setupTest();

  ctx.loads.during = ctx.releaseRules;

  const content = { ...ctx.content, activities: ctx.content.activities.slice(0, 1) };

  await expect(ctx.client.content.publish({ content })).rejects.toMatchObject({
    code: 'VERSION_REPLACED',
    data: { live: '2' },
  });
});

test('it publishes nothing that fails its check', async () => {
  const ctx = setupTest();
  const [activity] = ctx.content.activities;

  invariant(activity);

  const content = { ...ctx.content, activities: [{ ...activity, maximumMs: 10 }] };

  await expect(ctx.client.content.publish({ content })).rejects.toMatchObject({
    code: 'CONTENT_BROKEN',
    data: { failures: expect.toBeArrayOfSize(2) },
  });

  const pulled = await ctx.client.content.pull({});

  expect(pulled).toStrictEqual({ ...ctx.content });
});
