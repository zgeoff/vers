import { expect, spyOn, test } from 'bun:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { DeviceFault, GameClient } from '@vers/device';
import { waitFor } from '@zgeoff/testing';
import { z } from 'zod';
import { createWorld, replay, runSchema } from './create-world.ts';
import { serve } from './src/serve';
import { writeSteps } from './src/write-steps';
import type { World } from './start-world';
import { startWorld } from './start-world';
import {
  loadEncounter,
  loadWorldRules,
  fight as playFight,
  readSaved,
  required,
  start as startTap,
  turn,
  until as waitForCondition,
  withDevice,
} from './with-device';

const slow = process.env['VERS_SLOW_SIMULATOR'] === '1';

test.skipIf(!slow).each(['keys', 'replay'] as const)(
  'it drops a real %s reply and pays the retried close once',
  async (service) => {
    const gate = Promise.withResolvers<void>();
    const replies: Array<string> = [];

    await withDevice(
      {
        async beforeCloseReply(peer, id, kind) {
          if (peer !== service) {
            return;
          }

          replies.push(`${id}/${kind}`);

          if (replies.length === 1) {
            await gate.promise;
          }
        },
      },
      async (world, device) => {
        try {
          await playFight(world, device);
          await waitForCondition(() => replies.length > 0);

          const pending = await world.scan();

          expect(pending).toHaveLength(0);

          await world.killService(service, 99);

          expect(world.restarts).toStrictEqual([service]);
        } finally {
          gate.resolve();
        }

        await waitForCondition(world.advanceRetry);

        await waitForCondition(async () => {
          const rows = await world.scan();

          return rows.length === 1;
        }, 15_000);

        const paid = await world.scan();

        const close = required(paid[0]);
        const reply = `${close.entryID}/${service === 'keys' ? 'key' : 'proved'}`;

        expect(replies).toStrictEqual([reply, reply]);
        expect(close.xp).toBeGreaterThan(0);

        expect(world.clears).toStrictEqual([
          { avatarID: world.id, closeID: close.entryID, place: 0 },
        ]);

        const avatar = await world.read();

        expect(avatar.news.isHeld).toBe(false);
        expect(avatar.news.settledID).toBe(avatar.tipEntryID);
      },
    );
  },
);

test.skipIf(slow)(
  'it loses and delays real shop replies and resolves the first drop once',
  async () => {
    const world = await createWorld({ seed: 1 });

    const sell = {
      kind: 'call',
      device: 'laptop',
      feature: 'shop',
      name: 'sell',
      sent: { itemID: 'drop-0' },
    };

    try {
      const run = (step: unknown) => world.run(world.parse(step));

      await run({ kind: 'open-tab', device: 'laptop' });

      for (let index = 0; index < 3; index++) {
        await run({ kind: 'start-fight', device: 'laptop', place: 0 });
        await run({ kind: 'pass-time', ms: 60_000 });
        await run({ kind: 'leave-fight', device: 'laptop' });
        await run({ kind: 'settle' });
      }

      await run({ kind: 'lose-reply' });

      const lost = await run(sell);

      expect(lost).toBeNull();

      const paid = await world.read();

      expect(paid.player.goods.account.counts).toContainEqual(
        expect.objectContaining({ name: 'gold', amount: 15 }),
      );

      await run({ kind: 'delay-reply' });

      const delayed = await run(sell);

      expect(delayed).toBeNull();

      const waiting = await world.read();

      expect(waiting.delayed).toBe(true);

      await run({ kind: 'pass-time', ms: 1 });

      const intervening = await world.read();

      expect(intervening.delayed).toBe(true);
      expect(intervening.atMs).toBe(waiting.atMs + 1);

      await run({ kind: 'pass-time', ms: 1 });

      const released = await world.read();

      expect(released.delayed).toBe(false);

      const afterRetry = await world.read();

      expect(afterRetry.player.goods).toStrictEqual(paid.player.goods);

      const rules = await world.rest();

      expect(rules).toStrictEqual([]);
    } finally {
      await world.stop();
    }
  },
);

test.skipIf(slow)('it stops a tab during a save and opens the retained store', async () => {
  const world = await createWorld({ seed: 1 });

  try {
    const run = (step: unknown) => world.run(world.parse(step));

    await run({ kind: 'open-tab', device: 'laptop' });
    await run({ kind: 'kill-tab', device: 'laptop', afterSaves: 1 });
    await run({ kind: 'start-fight', device: 'laptop', place: 0 });

    const closed = await world.read();

    expect(closed.devices.laptop.status).toBeNull();

    await run({ kind: 'open-tab', device: 'laptop' });

    const reopened = await world.read();

    expect(reopened.devices.laptop.status).not.toBeNull();

    const rules = await world.rest();

    expect(rules).toStrictEqual([]);
  } finally {
    await world.stop();
  }
});

test.skipIf(slow)('it recovers tab and service interruptions during catch-up', async () => {
  const world = await createWorld({ seed: 1 });

  try {
    const run = (step: unknown) => world.run(world.parse(step));

    await run({ kind: 'open-tab', device: 'laptop' });
    await run({ kind: 'start-fight', device: 'laptop', place: 0 });
    await run({ kind: 'kill-tab', device: 'laptop', afterSaves: 1 });
    await run({ kind: 'kill-service', service: 'game', afterSaves: 1 });
    await run({ kind: 'pass-time', ms: 60_000 });

    const restarted = await world.rest();

    expect(restarted).toStrictEqual([]);

    const state = await world.read();

    expect(state.restarts).toStrictEqual(['game']);
    expect(state.player.rewards.length).toBeGreaterThan(0);
    expect(state.devices.laptop.unsent).toStrictEqual({ fights: 0, playedMs: 0 });
  } finally {
    await world.stop();
  }
});

test.skipIf(slow)('it reopens game storage after a service interruption', async () => {
  const world = await createWorld({ seed: 1 });

  try {
    const run = (step: unknown) => world.run(world.parse(step));

    await run({ kind: 'open-tab', device: 'laptop' });
    await run({ kind: 'kill-service', service: 'game', afterSaves: 1 });
    await run({ kind: 'start-fight', device: 'laptop', place: 0 });
    await run({ kind: 'settle' });

    const restarted = await world.read();

    expect(restarted.restarts).toStrictEqual(['game']);

    const rules = await world.rest();

    expect(rules).toStrictEqual([]);

    const paid = await world.read();

    expect(paid.player.rewards).toHaveLength(1);
  } finally {
    await world.stop();
  }
});

test.skipIf(slow)(
  'it shows transient findings on the step and replay without saving a clean rest',
  async () => {
    const checks = await import('./check-world.ts');

    const check = checks.checkWorld;

    const world = await createWorld({ seed: 1 });

    const observed = new WeakSet<object>();

    const spy = spyOn(checks, 'checkWorld').mockImplementation((game, when) => {
      if (when === 'at-rest' || observed.has(game)) {
        return check(game, when);
      }

      observed.add(game);

      return check(
        {
          ...game,
          async goods(cursor) {
            const page = await game.goods(cursor);

            return {
              ...page,
              account: { ...page.account, counts: [{ name: 'gold', amount: 15, grantID: 'test' }] },
            };
          },
        },
        when,
      );
    });

    const step = { kind: 'open-tab', device: 'laptop' } as const;
    const duringPlay = [{ step: 1, rules: ['goods-wrong'] }];
    const server = serve({ ...world, write: () => Promise.resolve(null) });

    try {
      try {
        const response = await fetch(new URL('steps', server.url), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(step),
        });

        const shown: unknown = await response.json();

        expect(shown).toMatchObject({ steps: 1, duringPlay });

        const next = await fetch(new URL('steps', server.url), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind: 'pass-time', ms: 1 }),
        });

        const clean: unknown = await next.json();

        expect(clean).toMatchObject({ steps: 2 });
        expect(clean).not.toHaveProperty('duringPlay');
      } finally {
        await server.stop(true);
        await world.stop();
      }

      const saved = await writeSteps(
        { kind: 'online', seed: 1, steps: [step] },
        async (steps) => {
          const copy = await createWorld({ seed: 1 });

          try {
            for (const action of steps) {
              await copy.run(action);
            }

            const rules = await copy.rest();

            expect(copy.duringPlay).toStrictEqual(duringPlay);

            return { rules, elapsedMs: 0 };
          } finally {
            await copy.stop();
          }
        },
        () => {
          throw new Error('Unexpected file');
        },
      );

      expect(saved).toStrictEqual({ broke: null });
    } finally {
      spy.mockRestore();
    }
  },
);

test.skipIf(slow)('it reports no pending findings on a clean replay', async () => {
  const world = await createWorld({ seed: 1 });

  try {
    await world.run({ kind: 'open-tab', device: 'laptop' });

    expect(world.duringPlay).toStrictEqual([]);
  } finally {
    await world.stop();
  }
});

test.skipIf(slow)('it replays a disconnected sale without sending it', async () => {
  const world = await createWorld({ seed: 1 });

  try {
    await world.run({ kind: 'open-tab', device: 'laptop' });
    await world.run({ kind: 'set-connection', device: 'laptop', to: 'off' });

    const answer = await world.run({
      kind: 'call',
      device: 'laptop',
      feature: 'shop',
      name: 'sell',
      sent: { itemID: 'drop-0' },
    });

    expect(answer).toStrictEqual({ kind: 'refused', reason: 'needs-connection' });

    const rules = await world.rest();

    expect(rules).toStrictEqual([]);
  } finally {
    await world.stop();
  }
});

test.each([
  ...new Bun.Glob(
    `saved/${process.env['VERS_SLOW_SIMULATOR'] === '1' ? 'slow' : 'ordinary'}/*.json`,
  ).scanSync({ cwd: import.meta.dir }),
])('it replays %s', async (name) => {
  const fileResult: unknown = await Bun.file(join(import.meta.dir, name)).json();

  const run = runSchema.parse(fileResult);

  const result = await replay({ ...run, trace: true });

  const state = required(result.trace).state;

  if (name === 'saved/slow/interruptions.json') {
    expect(state.lostReplies).toBe(1);
    expect(state.restarts).toStrictEqual(['game']);
    expect(state.player.rewards.length).toBeGreaterThanOrEqual(3);
    expect(state.devices.laptop.unsent).toStrictEqual({ fights: 0, playedMs: 0 });
  } else if (name === 'saved/ordinary/lost-answer.json' || name === 'saved/slow/backlog.json') {
    expect(state.lostReplies).toBe(
      run.steps.filter((step) => step.kind === 'lose-delivery-reply').length,
    );
  }

  const expected = {
    'saved/ordinary/lost-answer.json': 2,
    'saved/slow/backlog.json': 12,
  }[name];

  if (expected !== undefined) {
    expect(required(result.trace).state.player.rewards).toHaveLength(expected);

    expect(required(result.trace).state.devices.laptop.unsent).toStrictEqual({
      fights: 0,
      playedMs: 0,
    });
  }

  expect(result.duringPlay ?? []).toStrictEqual([]);
  expect(result.rules).toStrictEqual([]);
});

test.skipIf(slow)('it recovers a disconnected fight after restart', async () => {
  const steps = [
    { kind: 'open-tab', device: 'laptop' },
    { kind: 'set-connection', device: 'laptop', to: 'off' },
    { kind: 'start-fight', device: 'laptop', place: 0 },
    { kind: 'close-tab', device: 'laptop' },
    { kind: 'open-tab', device: 'laptop' },
  ] as const;

  const result = await setupTest(1, steps);
  const other = await setupTest(2, steps);
  const again = await setupTest(1, steps);

  expect(again.trace).toStrictEqual(result.trace);
  expect(again.rules).toStrictEqual(result.rules);
  expect(required(other.trace).saves).not.toStrictEqual(required(result.trace).saves);
  expect(required(result.trace).saves).toHaveLength(2);

  expect(required(result.trace).state.devices.laptop.unsent).toStrictEqual({
    fights: 0,
    playedMs: 0,
  });

  expect(result.rules).toStrictEqual([]);
});

test.skipIf(slow)(
  'it shows stored notices only on an active tab and keeps dismissal separate',
  async () => {
    const source = await import('./start-world.ts');
    const world = await source.startWorld();

    try {
      const notices = ['first', 'second'].map((id) => ({
        id,
        accountID: 'simulator',
        avatarID: world.id,
        reason: 'missing-link',
        lost: { fights: 2, playedMs: 6 },
      }));

      const written = await world.store.writeSignIn({
        accountID: 'simulator',
        signInNumber: 0,
        timeLeftMs: null,
        bases: [],
        kept: [],
        notices,
        nowMs: world.now(),
      });

      expect(written.kind).toBe('saved');

      const stored = await world.store.readNotices('simulator');

      expect(stored).toStrictEqual(notices);
      expect(world.visible()).toStrictEqual([]);
      expect(world.told).toStrictEqual([]);

      const device = await world.open();

      expect(world.visible()).toStrictEqual(notices);
      expect(world.told).toStrictEqual(notices);

      await device.dismissNotice('first');
      await world.close();

      expect(world.visible()).toStrictEqual([]);

      await world.open();

      expect(world.visible()).toStrictEqual(notices.slice(1));
      expect(world.told).toStrictEqual(notices);
    } finally {
      await world.stop();
    }
  },
);

test.skipIf(slow)('it sells a released drop once and detects altered observations', async () => {
  const source = await import('./start-world.ts');
  const checks = await import('./check-world.ts');
  const world = await source.startWorld();

  try {
    const device = await world.open();

    await device.chooseAvatar(world.id);

    for (let index = 0; index < 3; index++) {
      await device.startStage({
        avatarID: world.id,
        run: { kind: 'start' as const, nodeID: '0_0', activityID: 'map-fight' },
        leavesStageID: null,
      });

      world.advance(60_000);

      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      const saved = await readSaved(world, world.id);

      if (saved.play.openStage) {
        const loaded = await loadWorldRules(world, required(saved.play.openStage).version.number);

        await device.leaveStage({
          avatarID: world.id,
          stageID: required(loaded.rules.readCore(saved.play.core).openStage).id,
        });
      }

      await world.flush(device);

      const until = performance.now() + 1500;

      while (true) {
        const page = await world.scan();

        if (page.length > index) {
          break;
        }

        if (performance.now() > until) {
          throw new Error('unpaid fight');
        }

        await new Promise((resolve) => {
          setImmediate(resolve);
        });
      }

      await device.askForNews();
    }

    const original = await world.scan();

    expect(world.clears).toContainEqual({
      avatarID: world.id,
      closeID: required(original[0]).entryID,
      place: 0,
    });

    const owned = await world.goods();
    const readResult = await world.read();

    const tip = readResult.lastStoredID;

    for (const delivery of world.deliveries.slice(0, 2)) {
      const input = delivery.input;

      const reply = await world.deliver(input);

      expect(reply.outcome.kind).toBe('landed');
      expect(reply.lastStoredID).toBe(tip);
    }

    const scanResult = await world.scan();

    expect(scanResult).toStrictEqual(original);

    const goodsResult = await world.goods();

    expect(goodsResult).toStrictEqual(owned);

    const offers = await world.shop('listOffers', { afterID: null });

    const offerSchema = z.object({ itemID: z.string(), price: z.number() });

    const listing = z.object({
      offers: z.array(offerSchema),
    });

    const [offer] = listing.parse(offers).offers;

    assert.ok(offer);

    expect(offer.price).toBe(15);

    const sent = { itemID: offer.itemID };

    const before = await world.goods();

    expect(before.gear.some((row) => row.item.id === offer.itemID)).toBe(true);

    const lost = await world.shop('sell', sent, { loseReply: true });

    expect(lost).toStrictEqual({ kind: 'no-answer' });

    const committed = await world.goods();

    expect(committed.gear.some((row) => row.item.id === offer.itemID)).toBe(false);

    const retry = await world.shop('sell', sent);

    assert.ok('kind' in retry);

    expect(retry.kind).toBe('done');

    const goodsResult2 = await world.goods();

    expect(goodsResult2).toStrictEqual(committed);
    expect(world.batches.filter((batch) => batch.feature === 'shop')).toHaveLength(1);

    const goods = await world.goods();

    expect(goods.account.counts).toContainEqual(
      expect.objectContaining({ name: 'gold', amount: 15 }),
    );

    const failures = await checks.checkWorld(world, 'at-rest');

    expect(failures).toStrictEqual([]);

    const verify = async (change: Partial<World>, rule: string, detail?: string) => {
      const result = await checks.checkWorld({ ...world, ...change }, 'at-rest');

      assert.ok(result);

      expect(result.map((row) => row.rule)).toContain(rule);

      if (detail !== undefined) {
        expect(result).toContainEqual({ rule, detail });
      }
    };

    const paid = await world.scan();

    const altered = structuredClone(world.proofs);

    await verify({ clears: [] }, 'fight-half-paid');
    await verify({ clears: [...world.clears, required(world.clears[0])] }, 'fight-paid-twice');

    const last = altered.get(required(paid.at(-1)).entryID);

    assert.ok(last);

    last.proof = {
      ...last.proof,
      figures: [...last.proof.figures, { name: 'fight/kills', subject: 'enemy', amount: 1 }],
    };

    await verify({ proofs: altered }, 'fight-half-paid', 'report figures');

    const wrongXP = structuredClone(paid);
    const head = required(wrongXP[0]);

    wrongXP[0] = { ...head, xp: head.xp + 1 };

    await verify({ scan: () => Promise.resolve(wrongXP) }, 'fight-half-paid', 'unproved payment');

    const missingDrop = structuredClone(paid);
    const mint = missingDrop.find((row) => row.items.length);

    expect(mint).toBeDefined();

    assert.ok(mint);

    missingDrop[missingDrop.indexOf(mint)] = { ...mint, items: mint.items.slice(0, -1) };

    await verify({ scan: () => Promise.resolve(missingDrop) }, 'fight-half-paid', 'proved drops');

    const readSavedResult = await readSaved(world, world.id);

    const stale = structuredClone(readSavedResult);
    const core = z.looseObject({ xp: z.number() }).parse(stale.play.core);

    Object.assign(stale.play.core ?? {}, { xp: core.xp + 1 });

    await verify(
      {
        store: {
          ...world.store,
          readAvatar: () => Promise.resolve(stale),
          readUnsent: () => Promise.resolve([]),
        },
      },
      'fight-half-paid',
      'saved XP',
    );

    await verify(
      { goods: () => Promise.resolve({ account: { ...goods.account, counts: [] }, gear: [] }) },
      'goods-wrong',
      'owner inventory',
    );

    await verify({ proofs: new Map() }, 'fight-half-paid', 'unproved payment');
    await verify({ records: () => Promise.resolve([]) }, 'fight-half-paid', 'settled node records');
    await verify({ scan: () => Promise.resolve([...paid, required(paid[0])]) }, 'fight-paid-twice');
    await verify({ batches: world.batches.slice(1) }, 'fight-half-paid');

    const batches = structuredClone(world.batches);

    batches[batches.length - 1] = { ...required(batches.at(-1)), consents: [] };

    await verify({ batches }, 'goods-wrong');

    const accepted = structuredClone(world.accepted);

    required(accepted[0]).live = 'ended';

    await verify({ accepted }, 'landed-on-ended-history');
    await verify({ scan: () => Promise.resolve(paid.slice(1)) }, 'loss-untold');

    const avatar = await world.read();

    await verify(
      { read: () => Promise.resolve({ ...avatar, news: { ...avatar.news, isHeld: true } }) },
      'stuck',
    );
  } finally {
    await world.stop();
  }
});

test.skipIf(slow)(
  'it requests missing play, stores concurrent starts once and pays only on close',
  async () => {
    const source = await startWorld();

    try {
      const device = await source.open();

      await device.chooseAvatar(source.id);

      await device.startStage({
        avatarID: source.id,
        run: { kind: 'start' as const, nodeID: '0_0', activityID: 'map-fight' },
        leavesStageID: null,
      });

      await source.flush(device);

      source.advance(60_000);

      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      const saved = await readSaved(source, source.id);

      if (saved.play.openStage) {
        const loaded = await loadWorldRules(source, required(saved.play.openStage).version.number);

        await device.leaveStage({
          avatarID: source.id,
          stageID: required(loaded.rules.readCore(saved.play.core).openStage).id,
        });
      }

      await source.flush(device);
    } finally {
      await source.stop();
    }

    const [start, tail] = source.deliveries
      .filter((row) => row.input.links.length)
      .map((row) => row.input);

    assert.ok(start && tail);

    expect(tail.links.length).toBeGreaterThan(1);

    const world = await startWorld();

    try {
      const device = await world.open();

      await device.chooseAvatar(world.id);

      const initial = await world.goods();
      const deliverResult = await world.deliver(tail);

      expect(deliverResult.outcome.kind).toBe('resend');

      const readResult = await world.read();

      expect(readResult.lastStoredID).toBe(start.afterID);

      const replies = await Promise.all([world.deliver(start), world.deliver(start)]);

      for (const reply of replies) {
        expect(reply.outcome.kind).toBe('landed');
        expect(reply.lastStoredID).toBe(tail.afterID);
      }

      const middle = await world.deliver({ ...tail, links: tail.links.slice(0, -1) });

      expect(middle.outcome.kind).toBe('landed');
      expect(middle.lastStoredID).not.toBe(tail.afterID);

      const scanResult = await world.scan();

      expect(scanResult).toStrictEqual([]);

      const goodsResult = await world.goods();

      expect(goodsResult).toStrictEqual(initial);
      expect(world.batches).toHaveLength(0);

      const end = { ...tail, afterID: middle.lastStoredID, links: tail.links.slice(-1) };

      const deliverResult2 = await world.deliver(end);

      expect(deliverResult2.outcome.kind).toBe('landed');

      const until = performance.now() + 1500;

      while (performance.now() < until) {
        const rows = await world.scan();

        if (rows.length > 0) {
          break;
        }

        await new Promise((resolve) => {
          setImmediate(resolve);
        });
      }

      const paid = await world.scan();

      expect(paid).toHaveLength(1);

      const deliverResult3 = await world.deliver(tail);

      expect(deliverResult3.outcome.kind).toBe('landed');

      const scanResult2 = await world.scan();

      expect(scanResult2).toStrictEqual(paid);
      expect(world.batches).toHaveLength(1);
    } finally {
      await world.stop();
    }
  },
);

test.skipIf(slow).each([
  [5000, 2],
  [60_000, 3],
])('it earns the same play across a disconnected restart at %i ms', async (elapsedMs, fights) => {
  const tab = { kind: 'open-tab', device: 'laptop' } as const;
  const start = { kind: 'start-fight', device: 'laptop', place: 0 } as const;
  const wait = { kind: 'pass-time', ms: elapsedMs } as const;
  const close = { kind: 'close-tab', device: 'laptop' } as const;
  const leave = { kind: 'leave-fight', device: 'laptop' } as const;

  const run = (gap: Array<typeof tab | typeof wait | typeof close>) =>
    setupTest(1, [
      tab,
      { kind: 'set-connection', device: 'laptop', to: 'off' },
      start,
      ...gap,
      leave,
      start,
      wait,
      leave,
      close,
      tab,
    ]);

  const watched = await run([wait]);
  const resumed = await run([close, wait, tab]);

  for (const result of [watched, resumed]) {
    expect(result.rules).toStrictEqual([]);
    expect(required(result.trace).state.player.rewards).toHaveLength(fights);

    expect(required(result.trace).state.devices.laptop.unsent).toStrictEqual({
      fights: 0,
      playedMs: 0,
    });
  }

  const links = (result: typeof watched) => result.trace.saves.flatMap((save) => save.write.links);

  const roles = links(watched).flatMap((link) =>
    link.kind === 'entry' ? [required(link.entry).role] : [],
  );

  expect(roles).toStrictEqual(
    Array.from({ length: fights }, () => ['opens', 'closes'] as const).flat(),
  );

  expect(links(resumed)).toStrictEqual(links(watched));
  expect(required(resumed.trace).state.player).toStrictEqual(required(watched.trace).state.player);
});

test.skipIf(slow)('it reports a failed start and retries from the last save', async () => {
  const reports: Array<string> = [];
  let attempts = 0;

  await withDevice(
    {
      report: (fault) => {
        reports.push(fault.kind);
      },
    },
    async (world, device) => {
      const before = await readSaved(world, world.id);

      const playSchema = z.looseObject({ openStage: z.object({}) });
      const avatarSchema = z.looseObject({ play: playSchema });
      const rowSchema = z.looseObject({ avatar: avatarSchema });
      const clone = globalThis.structuredClone;

      const fault = spyOn(globalThis, 'structuredClone').mockImplementation((value, options) => {
        if (
          typeof value === 'object' &&
          value !== null &&
          'rows' in value &&
          value.rows instanceof Map &&
          rowSchema.safeParse(value.rows.get(world.id)).success &&
          ++attempts === 1
        ) {
          throw new Error('simulated memory save failure');
        }

        return clone(value, options);
      });

      try {
        const startStageResult = await device.startStage({ ...startTap, avatarID: world.id });

        expect(startStageResult).toStrictEqual({
          kind: 'stopped',
          reason: 'cannot-save',
        });
      } finally {
        fault.mockRestore();
      }

      expect(required(world.status()).doing).toStrictEqual({
        kind: 'stopped',
        reason: 'cannot-save',
      });

      expect(reports).toStrictEqual(['cannot-save']);

      const readSavedResult = await readSaved(world, world.id);

      expect(readSavedResult.play).toStrictEqual(before.play);
      expect(world.commits).toHaveLength(0);

      await playFight(world, device);

      await waitForCondition(async () => {
        const settledRows = await world.scan();

        return settledRows.length === 1;
      });

      expect(attempts).toBe(1);
      expect(reports).toHaveLength(1);
    },
  );
});

test.skipIf(slow)('it stops on a damaged middle step with the correct endpoint', async () => {
  let damage = false;
  const reports: Array<DeviceFault> = [];
  let activated = 0;

  await withDevice(
    {
      report: (fault) => {
        reports.push(fault);
      },
      async load(load) {
        const loaded = await load();

        if (!damage) {
          return loaded;
        }

        assert.equal(loaded.kind, 'loaded');

        const rules = loaded.rules;

        return {
          ...loaded,
          rules: {
            ...rules,
            createStage(input) {
              const fight = rules.createStage(input);

              return {
                ...fight,
                advance(elapsedMs) {
                  const frames = structuredClone(fight.advance(elapsedMs));

                  if (frames.length >= 3) {
                    const middle = required(frames[1]);

                    Object.assign(middle, { atMs: middle.atMs - 1 });

                    activated++;
                  }

                  return frames;
                },
                readOutcome: () => ({ ...fight.readOutcome(), end: 'running' }),
              };
            },
          },
        };
      },
    },
    async (world, device) => {
      await device.startStage({ ...startTap, avatarID: world.id });

      const readSavedResult = await readSaved(world, world.id);

      const play = readSavedResult.play;

      const loaded = await loadWorldRules(world, required(play.openStage).version.number);

      const stage = required(loaded.rules.readCore(play.core).openStage);
      const frames = loaded.rules.createStage(stage.input).advance(60_000);

      expect(frames.length).toBeGreaterThanOrEqual(3);

      await world.flush(device);

      const open = required(play.openStage);

      world.connect(false);

      damage = true;

      world.advance(60_000);

      await turn();

      damage = false;

      const saved = await world.store.readSteps(world.id, open.entryID);

      expect(saved.length).toBe(frames.length);
      expect(required(saved[1]).atMs).toBe(required(frames[1]).atMs - 1);

      expect(saved.at(-1)).toMatchObject({
        atMs: required(frames.at(-1)).atMs,
        result: required(frames.at(-1)).result,
      });

      const count = world.commits.length;

      world.advance(1000);

      await turn();

      expect(activated).toBe(1);

      expect(reports).toStrictEqual([
        { kind: 'step-differs', openEntryID: open.entryID, version: open.version.number },
      ]);

      expect(required(world.status()).doing).toStrictEqual({
        kind: 'stopped',
        reason: 'step-differs',
      });

      expect(world.commits).toHaveLength(count);

      const readStepsResult = await world.store.readSteps(world.id, open.entryID);

      expect(readStepsResult).toStrictEqual(saved);
    },
  );
});

test.skipIf(slow)(
  'it stores later play during blocked proof and drains without another delivery',
  async () => {
    const gate = Promise.withResolvers<void>();
    let calls = 0;

    await withDevice(
      {
        replay: async (_, run) => {
          const proof = await run();

          calls++;

          await gate.promise;

          return proof;
        },
      },
      async (world, device) => {
        try {
          await playFight(world, device);
          await waitForCondition(() => calls > 0);

          const first = await world.read();

          await playFight(world, device);

          const readResult = await world.read();

          expect(readResult.tipEntryID).not.toBe(first.tipEntryID);

          const scanResult = await world.scan();

          expect(scanResult).toHaveLength(0);
        } finally {
          gate.resolve();
        }

        await waitForCondition(async () => {
          const settledRows = await world.scan();

          return settledRows.length === 2;
        });

        expect(calls).toBeGreaterThanOrEqual(2);
      },
    );
  },
);

test.skipIf(slow)(
  'it holds a replay service difference while later play lands without a loss notice',
  async () => {
    let mismatches = 0;
    let corrupt = false;

    await withDevice(
      {
        replay: (_, run) => {
          if (!corrupt) {
            return run();
          }

          mismatches++;

          return { kind: 'differs', differences: [{ path: 'xp', proved: 1, sent: 2 }] };
        },
      },
      async (world, device) => {
        await playFight(world, device);

        await waitForCondition(async () => {
          const settledRows = await world.scan();

          return settledRows.length === 1;
        });

        const paid = await world.scan();
        const goods = await world.goods();

        corrupt = true;

        await playFight(world, device);

        await waitForCondition(async () => {
          const readResult = await world.read();

          return readResult.news.isHeld;
        });

        expect(mismatches).toBe(1);

        const held = await world.read();

        await playFight(world, device);

        const later = await world.read();

        expect(later.tipEntryID).not.toBe(held.tipEntryID);
        expect(later.news.isHeld).toBe(true);
        expect(later.news.settledID).toBe(held.news.settledID);

        const scanResult2 = await world.scan();

        expect(scanResult2).toStrictEqual(paid);

        const goodsResult = await world.goods();

        expect(goodsResult).toStrictEqual(goods);
        expect(world.told).toHaveLength(0);
      },
    );
  },
);

test.skipIf(!slow)(
  'it retries ten busy proof responses without holding or paying early',
  async () => {
    const attempts: Array<number> = [];
    const calls = Array.from({ length: 11 }, () => Promise.withResolvers<void>());
    let now: () => number;

    await withDevice(
      {
        replay: (_, run) => {
          calls[attempts.length]?.resolve();
          attempts.push(now());

          return attempts.length <= 10 ? { kind: 'busy' } : run();
        },
      },
      async (world, device) => {
        now = world.now;

        await playFight(world, device);

        for (const call of calls.slice(0, 10)) {
          await call.promise;

          const readResult = await world.read();

          expect(readResult.news.isHeld).toBe(false);

          const scanResult = await world.scan();

          expect(scanResult).toHaveLength(0);

          await waitForCondition(world.advanceRetry);
        }

        await required(calls[10]).promise;

        await waitForCondition(async () => {
          const settledRows = await world.scan();

          return settledRows.length === 1;
        });

        const intervals = attempts
          .slice(1, 11)
          .map((time, index) => time - required(attempts[index]));

        console.info(
          'Busy retry intervals in ms',
          intervals.map((interval) => Math.round(interval)).join(','),
        );

        expect(intervals.every((intervalMs) => intervalMs === 1000)).toBe(true);

        const readResult2 = await world.read();

        expect(readResult2.news.isHeld).toBe(false);
      },
    );
  },
);

test.skipIf(slow)(
  'it repeats an unanswered first attachment with one number and empty histories',
  async () => {
    const attempts: Array<Parameters<GameClient['takeDevice']>[0]> = [];

    const world = await startWorld(1, {
      async takeDevice(input, take) {
        attempts.push(structuredClone(input));

        const answer = await take();

        expect(answer.kind).toBe('answered');

        return attempts.length === 1 ? { kind: 'no-answer' } : answer;
      },
    });

    try {
      await expect(world.open()).rejects.toThrow('device ended before ready');

      await world.close();

      const device = await world.open();

      expect(attempts).toHaveLength(2);
      expect(required(attempts[0]).histories).toStrictEqual([]);
      expect(attempts[1]).toStrictEqual(attempts[0]);
      expect(world.calls.filter((call) => call === 'createSignInNumber')).toHaveLength(1);

      const chooseAvatarResult = await device.chooseAvatar(world.id);

      expect(chooseAvatarResult.kind).toBe('chosen');
      expect(world.calls).toContain('revealNodes');
    } finally {
      await world.stop();
    }
  },
);

test.skipIf(slow)(
  'it persists a numbered defeat choice and stops repeating after reload',
  async () => {
    await withDevice({}, async (world, device) => {
      world.connect(false);

      await device.startStage({ ...startTap, avatarID: world.id });
      await device.setAfterDefeat('retry');

      const plan = async () => {
        const readSavedResult = await readSaved(world, world.id);

        return required(readSavedResult.play.plan);
      };

      const retry = await plan();

      expect(retry.afterDefeat).toBe('retry');

      await world.close();

      const reopened = await world.open();
      const planResult = await plan();

      expect(planResult).toStrictEqual(retry);

      await reopened.setAfterDefeat('stop');

      const planResult2 = await plan();

      expect(planResult2.number).toBe(retry.number + 1);

      const planResult3 = await plan();

      expect(planResult3.afterDefeat).toBe('stop');

      world.connect(true);

      const sendAllResult = await reopened.sendAll();

      expect(sendAllResult.kind).toBe('sent');
    });
  },
);

test.skipIf(slow)('it refuses new starts during update and waits for a paid tip', async () => {
  const world = await startWorld(1);

  let finished: Promise<ReadonlyArray<PromiseSettledResult<unknown>>> = Promise.resolve([]);

  const check = async () => {
    const device = await world.open();

    await device.chooseAvatar(world.id);
    await device.startStage({ ...startTap, avatarID: world.id });

    let done = false;

    const finish = async () => {
      try {
        return await device.finishForUpdate();
      } finally {
        done = true;
      }
    };

    finished = Promise.allSettled([finish()]);

    await turn();

    expect(done).toBe(false);

    const startStageResult = await device.startStage({ ...startTap, avatarID: world.id });

    expect(startStageResult).toStrictEqual({
      kind: 'refused',
      reason: 'update-needed',
    });

    const saved = await readSaved(world);

    const opening = required(saved.play.openStage);
    const stage = `stage ${opening.stageID ?? opening.entryID}, opening ${opening.entryID}`;

    await world.flush(device);

    await waitFor(
      () => {
        const entries = world.settlements.filter((row) => row.avatarID === world.id);

        expect(entries.map((row) => row.entryID)).toContain(opening.entryID);
      },
      { timeoutMs: 1500, label: `opening settlement for ${stage}` },
    );

    const pending = await readSaved(world);

    expect(pending.play.openStage?.entryID).toBe(opening.entryID);
    expect(done).toBe(false);

    world.advance(60_000);

    await turn();

    await world.flush(device);

    await waitFor(
      async () => {
        const settledRows = await world.scan();

        expect(settledRows).toHaveLength(1);
      },
      { timeoutMs: 1500, label: `closing reward for ${stage}` },
    );

    await device.askForNews();

    world.advance(100);

    const finishedResult = await finished;

    expect(finishedResult).toStrictEqual([{ status: 'fulfilled', value: { kind: 'finished' } }]);

    const avatar = await world.read();

    expect(avatar.tipEntryID).toBe(avatar.news.settledID);
  };

  const checked = await Promise.allSettled([check()]);
  const stopped = await Promise.allSettled([world.stop()]);
  const updated = await finished;

  const failures: Array<unknown> = [];

  for (const result of [...checked, ...updated, ...stopped]) {
    if (result.status === 'rejected') {
      failures.push(result.reason);
    }
  }

  if (failures.length > 0) {
    const [first] = failures;
    const message = first instanceof Error ? first.message : 'Update failed';

    throw new AggregateError(failures, message, { cause: first });
  }
});

test.skipIf(slow)(
  'it retains play through unavailable delivery and waits for the delayed answer',
  async () => {
    const gate = Promise.withResolvers<void>();
    let missing = true;
    let delayed = false;

    await withDevice(
      {
        deliver: async (input, send) => {
          if (missing) {
            return { kind: 'no-answer' };
          }

          if (input.links.length > 0) {
            delayed = true;

            await gate.promise;
          }

          return send();
        },
      },
      async (world, device) => {
        await device.startStage({ ...startTap, avatarID: world.id });

        const sendAllResult = await device.sendAll();

        expect(sendAllResult).toStrictEqual({ kind: 'no-answer' });

        const tail = await world.store.readUnsent(world.id);

        expect(tail.length).toBeGreaterThan(0);

        missing = false;

        let returned = false;

        const pending = device.sendAll().then((answer) => {
          returned = true;

          return answer;
        });

        try {
          await waitForCondition(() => delayed);

          expect(returned).toBe(false);

          const readUnsentResult = await world.store.readUnsent(world.id);

          expect(readUnsentResult).toStrictEqual(tail);
        } finally {
          gate.resolve();
        }

        const pendingResult = await pending;

        expect(pendingResult).toStrictEqual({ kind: 'sent' });

        const readUnsentResult2 = await world.store.readUnsent(world.id);

        expect(readUnsentResult2).toHaveLength(0);
        expect(world.told).toHaveLength(0);
      },
    );
  },
);

test.skipIf(slow)(
  'it keeps selection through an offline leave and permits a switch only after stopping',
  async () => {
    await withDevice({}, async (world, device) => {
      const second = await world.createSecondAvatar();

      expect(second).not.toBe(world.id);

      const chooseAvatarResult = await device.chooseAvatar(second);

      expect(chooseAvatarResult.kind).toBe('chosen');

      const chooseAvatarResult2 = await device.chooseAvatar(world.id);

      expect(chooseAvatarResult2.kind).toBe('chosen');

      world.connect(false);

      const startStageResult = await device.startStage({ ...startTap, avatarID: world.id });

      expect(startStageResult.kind).toBe('written');

      const chooseAvatarResult3 = await device.chooseAvatar(second);

      expect(chooseAvatarResult3).toStrictEqual({
        kind: 'refused',
        reason: 'another-avatar-is-playing',
      });

      const saved = await readSaved(world, world.id);
      const loaded = await loadWorldRules(world, required(saved.play.openStage).version.number);

      const stageID = required(loaded.rules.readCore(saved.play.core).openStage).id;

      const leaveStageResult = await device.leaveStage({ avatarID: world.id, stageID });

      expect(leaveStageResult.kind).toBe('written');

      const stopped = await readSaved(world, world.id);

      expect(stopped.play.openStage).toBeNull();
      expect(required(stopped.play.plan).repeats).toBeNull();

      world.advance(60_000);

      await turn();

      const readSavedResult = await readSaved(world, world.id);

      expect(readSavedResult.play).toStrictEqual(stopped.play);

      const chooseAvatarResult4 = await device.chooseAvatar(second);

      expect(chooseAvatarResult4.kind).toBe('chosen');

      const readAccountResult = await world.store.readAccount('simulator');

      expect(required(readAccountResult).playingAvatarID).toBe(second);

      const readSavedResult2 = await readSaved(world, second);

      expect(readSavedResult2.play.openStage).toBeNull();

      world.connect(true);

      const sendAllResult = await device.sendAll();

      expect(sendAllResult).toStrictEqual({ kind: 'sent' });

      await waitForCondition(async () => {
        const settledRows = await world.scan();

        return settledRows.length === 1;
      });
    });
  },
);

test.skipIf(slow)('it waits for the close save before sendAll can confirm delivery', async () => {
  const gate = Promise.withResolvers<void>();
  let blocked = false;
  let delay = false;

  await withDevice(
    {
      async load(load) {
        if (delay) {
          blocked = true;

          await gate.promise;
        }

        return load();
      },
    },
    async (world, device) => {
      await device.startStage({ ...startTap, avatarID: world.id });
      await world.flush(device);

      delay = true;

      world.advance(60_000);

      let returned = false;

      const sending = device.sendAll().then((answer) => {
        returned = true;

        return answer;
      });

      try {
        await waitForCondition(() => blocked);

        const readSavedResult = await readSaved(world, world.id);

        expect(readSavedResult.play.openStage).not.toBeNull();

        const unpaidRows = await world.scan();

        expect(unpaidRows).toHaveLength(0);
        expect(returned).toBe(false);
      } finally {
        gate.resolve();
      }

      const sendingResult = await sending;

      expect(sendingResult).toStrictEqual({ kind: 'sent' });

      const readUnsentResult = await world.store.readUnsent(world.id);

      expect(readUnsentResult).toHaveLength(0);

      await waitForCondition(async () => {
        const settledRows = await world.scan();

        return settledRows.length === 1;
      });
    },
  );
});

test.skipIf(slow)(
  'it returns no-answer after storage and sends the same close once on retry',
  async () => {
    await withDevice({}, async (world, device) => {
      await device.startStage({ ...startTap, avatarID: world.id });
      await world.flush(device);

      world.loseNextReply();
      world.advance(60_000);

      const sendAllResult = await device.sendAll();

      expect(sendAllResult).toStrictEqual({ kind: 'no-answer' });
      expect(world.lostReplies()).toBe(1);

      const saved = await readSaved(world, world.id);
      const readResult = await world.read();

      expect(readResult.lastStoredID).toBe(saved.play.lastLinkID);

      const readUnsentResult = await world.store.readUnsent(world.id);

      expect(readUnsentResult.length).toBeGreaterThan(0);

      await waitForCondition(async () => {
        const settledRows = await world.scan();

        return settledRows.length === 1;
      });

      const paid = await world.scan();
      const owned = await world.goods();

      world.connect(true);

      const sendAllResult2 = await device.sendAll();

      expect(sendAllResult2).toStrictEqual({ kind: 'sent' });

      const readUnsentResult2 = await world.store.readUnsent(world.id);

      expect(readUnsentResult2).toHaveLength(0);

      const scanResult2 = await world.scan();

      expect(scanResult2).toStrictEqual(paid);

      const goodsResult = await world.goods();

      expect(goodsResult).toStrictEqual(owned);
    });
  },
);

test.skipIf(slow).each(['leave', 'stop', 'retry'])(
  'it counts unfinished kills and respects %s across reload',
  async (choice) => {
    await withDevice({ load: loadEncounter }, async (world, device) => {
      world.connect(false);

      const decision = choice === 'retry' ? 'retry' : 'stop';

      await device.setAfterDefeat(decision);

      const startStageResult = await device.startStage({ ...startTap, avatarID: world.id });

      expect(startStageResult).toStrictEqual({
        kind: 'written',
      });

      const play = async () => {
        const readSavedResult = await readSaved(world, world.id);

        return readSavedResult.play;
      };

      const first = await play();
      const loadedRules = await loadWorldRules(world, required(first.openStage).version.number);

      const rules = loadedRules.rules;
      const stage = required(rules.readCore(first.core).openStage);
      const fight = rules.createStage(stage.input);

      fight.advance(1500);

      expect(fight.readOutcome()).toMatchObject({
        end: 'running',
        total: { xp: 10 },
        atLastWave: { xp: 0 },
      });

      fight.advance(2001);

      expect(fight.readOutcome()).toMatchObject({
        end: 'defeated',
        cause: 'death',
        atMs: 2001,
        total: { xp: 10 },
        atLastWave: { xp: 0 },
      });

      await world.close();

      const resumed = await world.open();
      const playResult = await play();

      expect(playResult.plan).toStrictEqual(first.plan);

      if (choice === 'leave') {
        world.advance(6500);

        const leaveStageResult = await resumed.leaveStage({
          avatarID: world.id,
          stageID: stage.id,
        });

        expect(leaveStageResult).toStrictEqual({
          kind: 'written',
        });

        world.advance(6001);
      } else {
        world.advance(12_501);
      }

      await resumed.sendAll();

      const saved = await play();

      const core = rules.readCore(saved.core);
      const expectedXP = choice === 'leave' ? 0 : 9;

      expect(core.xp).toBe(expectedXP);

      const readUnsentResult = await world.store.readUnsent(world.id);

      const entries = readUnsentResult.flatMap((link) =>
        link.kind === 'entry' ? [link.entry.role] : [],
      );

      if (choice === 'retry') {
        expect(entries).toStrictEqual(['opens', 'closes', 'opens']);
        expect(required(core.openStage).place.startNumber).toBe(1);
        expect(required(saved.plan).repeats).toStrictEqual(startTap.run);
      } else {
        expect(entries).toStrictEqual(['opens', 'closes']);
        expect(core.openStage).toBeNull();
        expect(required(saved.plan).repeats).toBeNull();
      }
    });
  },
);

test.skipIf(slow).each(['the first start', 'setup', 'catch-up'])(
  'it queues leave during %s and stops only a saved stage',
  async (phase) => {
    const gate = Promise.withResolvers<void>();
    let block = false;
    let entered = false;

    await withDevice(
      {
        async load(load) {
          if (block) {
            entered = true;

            await gate.promise;
          }

          return loadEncounter(load, true);
        },
      },
      async (world, device) => {
        world.connect(false);

        const play = async () => {
          const readSavedResult = await readSaved(world, world.id);

          return readSavedResult.play;
        };

        if (phase !== 'the first start') {
          await device.startStage({ ...startTap, avatarID: world.id });
        }

        if (phase === 'catch-up') {
          world.advance(5100);

          await waitForCondition(() => world.frame() !== null);
        }

        const before = await play();

        block = true;

        const pending =
          phase === 'the first start'
            ? device.startStage({ ...startTap, avatarID: world.id })
            : undefined;

        if (!pending) {
          const elapsed = phase === 'setup' ? 100 : 70_000;

          world.advance(elapsed);
        }

        let leave;

        try {
          await waitForCondition(() => entered);

          if (phase === 'catch-up') {
            expect(device.readStatus().doing.kind).toBe('catching-up');
          }

          const stageID = pending ? '0_0:0:0' : required(required(before.openStage).stageID);

          if (pending) {
            expect(before.openStage).toBeNull();
            expect(world.frame()).toBeNull();
          } else {
            expect(stageID).toBe('0_0:0:0');

            if (phase === 'catch-up') {
              expect(world.frame()).not.toBeNull();
            }
          }

          leave = device.leaveStage({ avatarID: world.id, stageID });

          const playResult = await play();

          expect(playResult).toStrictEqual(before);
        } finally {
          gate.resolve();
        }

        if (pending) {
          const started = await pending;
          const refused = await leave;

          expect(started).toStrictEqual({ kind: 'written' });
          expect(refused).toStrictEqual({ kind: 'refused', reason: 'another-fight-is-open' });

          const saved = await play();

          const stageID = required(required(saved.openStage).stageID);

          expect(stageID).toBe('0_0:0:0');

          leave = device.leaveStage({ avatarID: world.id, stageID });
        }

        const leaveResult = await leave;

        expect(leaveResult).toStrictEqual({ kind: 'written' });

        const stopped = await play();

        expect(required(stopped.plan).repeats).toBeNull();
        expect(stopped.openStage).toBeNull();

        world.advance(60_000);

        await device.sendAll();

        const playResult2 = await play();

        expect(playResult2).toStrictEqual(stopped);
      },
    );
  },
);

test.skipIf(slow)(
  'it rejects stale selection actions after a replacement stage opens',
  async () => {
    await withDevice({}, async (world, device) => {
      world.connect(false);

      await device.startStage({ ...startTap, avatarID: world.id });

      const play = async () => {
        const readSavedResult = await readSaved(world, world.id);

        return readSavedResult.play;
      };

      const first = await play();
      const loadedRules = await loadWorldRules(world, required(first.openStage).version.number);

      const rules = loadedRules.rules;
      const stale = required(rules.readCore(first.core).openStage).id;
      const replace = { ...startTap, avatarID: world.id, leavesStageID: stale };

      const startStageResult = await device.startStage(replace);

      expect(startStageResult).toStrictEqual({ kind: 'written' });

      const next = await play();

      expect(required(rules.readCore(next.core).openStage).id).not.toBe(stale);

      const refusal = { kind: 'refused', reason: 'another-fight-is-open' } as const;

      const startStageResult2 = await device.startStage(replace);

      expect(startStageResult2).toStrictEqual(refusal);

      const leaveStageResult = await device.leaveStage({ avatarID: world.id, stageID: stale });

      expect(leaveStageResult).toStrictEqual(refusal);

      const playResult = await play();

      expect(playResult).toStrictEqual(next);

      const readAccountResult = await world.store.readAccount('simulator');

      expect(required(readAccountResult).playingAvatarID).toBe(world.id);
    });
  },
);

test.skipIf(slow)(
  'it drains a mixed outage after missing and delayed delivery and busy proof',
  async () => {
    const gate = Promise.withResolvers<void>();
    let delay = false;
    let missing = 0;
    const attempts: Array<string> = [];
    let delayed: Parameters<GameClient['deliver']>[0]['links'] | undefined;

    await withDevice(
      {
        async deliver(input, send) {
          if (input.links.length === 0) {
            return send();
          }

          if (!delay) {
            missing++;

            return { kind: 'no-answer' };
          }

          delayed = input.links;

          await gate.promise;

          return send();
        },
        replay: (fight, run) => (attempts.push(fight.entry.role) === 1 ? { kind: 'busy' } : run()),
      },
      async (world, device) => {
        await device.startStage({ ...startTap, avatarID: world.id });

        world.advance(8000);

        const sendAllResult = await device.sendAll();

        expect(sendAllResult).toStrictEqual({ kind: 'no-answer' });
        expect(missing).toBeGreaterThan(0);

        const tail = await world.store.readUnsent(world.id);

        expect(tail.map((x) => (x.kind === 'entry' ? x.entry.role : x.kind))).toStrictEqual([
          'opens',
          'step',
          'step',
          'step',
          'closes',
        ]);

        delay = true;

        const sending = device.sendAll();

        try {
          await waitForCondition(() => delayed !== undefined);

          expect(delayed).toStrictEqual(tail);

          const readUnsentResult = await world.store.readUnsent(world.id);

          expect(readUnsentResult).toStrictEqual(tail);
          expect(attempts).toHaveLength(0);
        } finally {
          gate.resolve();
        }

        const sendingResult = await sending;

        expect(sendingResult).toStrictEqual({ kind: 'sent' });

        await waitForCondition(() => attempts.length === 1);

        const readUnsentResult2 = await world.store.readUnsent(world.id);

        expect(readUnsentResult2).toHaveLength(0);

        const scanResult = await world.scan();

        expect(scanResult).toHaveLength(0);

        const readResult = await world.read();

        expect(readResult.news.isHeld).toBe(false);

        await waitForCondition(world.advanceRetry);

        await waitForCondition(async () => {
          const settledRows = await world.scan();

          return settledRows.length === 1;
        });

        expect(attempts).toStrictEqual(['opens', 'opens', 'closes']);
        expect(world.told).toHaveLength(0);

        const readNoticesResult = await world.store.readNotices('simulator');

        expect(readNoticesResult).toStrictEqual([]);
      },
    );
  },
);

test.skipIf(slow).each(['leave', 'replace', 'start'])(
  'it rejects stale avatar A %s on B',
  async (kind) => {
    const world = await startWorld(1);

    try {
      const device = await world.open();

      await device.chooseAvatar(world.id);

      const secondID = await world.createSecondAvatar();

      const start = {
        avatarID: world.id,
        run: { kind: 'start' as const, nodeID: '0_0', activityID: 'map-fight' },
        leavesStageID: null,
      };

      const tap = { avatarID: world.id, stageID: '0_0:0:0' };

      if (kind !== 'start') {
        const startStageResult = await device.startStage(start);

        expect(startStageResult).toStrictEqual({ kind: 'written' });

        const leaveStageResult = await device.leaveStage(tap);

        expect(leaveStageResult).toStrictEqual({ kind: 'written' });
      }

      const chooseAvatarResult = await device.chooseAvatar(secondID);

      expect(chooseAvatarResult).toStrictEqual({ kind: 'chosen' });

      world.connect(false);

      if (kind !== 'start') {
        const startStageResult = await device.startStage({ ...start, avatarID: secondID });

        expect(startStageResult).toStrictEqual({ kind: 'written' });
      }

      const snapshot = () =>
        Promise.all(
          [world.id, secondID].map(async (id) => {
            const readSavedResult = await readSaved(world, id);

            return readSavedResult.play;
          }),
        );

      const before = await snapshot();

      const intended = kind === 'replace' ? { ...start, leavesStageID: tap.stageID } : start;

      const answer =
        kind === 'leave' ? await device.leaveStage(tap) : await device.startStage(intended);

      const after = await snapshot();

      const changed = after.map((play, index) => !Bun.deepEquals(play, before[index]));

      expect(changed).toStrictEqual([false, false]);
      expect(answer).toStrictEqual({ kind: 'refused', reason: 'another-avatar-is-playing' });
    } finally {
      await world.stop();
    }
  },
);

async function setupTest(seed: number, steps: ReadonlyArray<unknown>) {
  const world = await createWorld({ seed });

  try {
    const answers = [];

    for (const step of steps) {
      const answer = await world.run(world.parse(step));

      answers.push(answer);
    }

    const rules = await world.rest();
    const state = await world.read();

    return { rules, trace: { answers, state, saves: world.saves() } };
  } finally {
    await world.stop();
  }
}
