import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTrustingReplay, startLocalGame } from '@vers/local-game';
import { image } from '@vers/local-game/image';
import { createSaveCalls } from '@vers/local-game/save';
import { createDiskFolders } from '@vers/local-game/test-utils';
import type { GameParts, PlayerCalls } from '@vers/play/contract';
import { importRules } from '@vers/scripts/import-rules';
import { createWorld } from '../../create-world';

async function setupTest() {
  const names = ['features.db', 'game.db', 'save.db'] as const;

  const world = await createWorld({ kind: 'offline', seed: 12 });

  const root = mkdtempSync(join(tmpdir(), 'save-file-'));
  const folders = createDiskFolders(root);

  onTestFinished(async () => {
    rmSync(root, { recursive: true, force: true });

    await world.stop();
  });

  const clock = { now: world.now };
  const replay = createTrustingReplay(importRules);

  // the calls that a player's device makes to the game of one folder
  const openGame = async (folder: string, played: GameParts['replay'] = replay) => {
    const opened = Promise.withResolvers<PlayerCalls>();
    const files = folders.openFolder(folder);

    const game = await startLocalGame({
      files: files.files,
      createLink: () => ({
        open: (calls) => {
          opened.resolve(calls.players);

          return Promise.resolve({ stop: () => Promise.resolve() });
        },
      }),
      image,
      replay: played,
      random: randomBytes,
      clock,
      reportError: () => {},
    });

    const calls = await opened.promise;

    const stop = async () => {
      await game.stop();

      files.close();
    };

    return { calls, stop };
  };

  // what the device asks about the save, over files of the test's own
  const openCalls = (live: ReadonlyArray<{ name: string; bytes: Uint8Array }>) =>
    createSaveCalls({
      folders,
      image,
      clock,
      random: randomBytes,
      replay,
      files: {
        readBytes: (name) => {
          const file = live.find((saved) => saved.name === name);

          assert.ok(file);

          return file.bytes;
        },
      },
    });

  return {
    world,
    openGame,
    player: { accountID: world.accountID, sessionID: null },
    run: (step: unknown) => world.run(world.parse(step)),

    // the bytes of each file, as its worker reads them while the game plays on
    readLive: () =>
      names.map((name) => {
        const path = join(root, `${crypto.randomUUID()}-${name}`);

        world.copySaveFile(name, path);

        return { name, bytes: new Uint8Array(readFileSync(path)) };
      }),
    writeFolder: async (files: ReadonlyArray<{ name: string; bytes: Uint8Array }>) => {
      const folder = await folders.createEmpty();

      for (const file of files) {
        folder.files.writeBytes(file.name, file.bytes);
      }

      return folder;
    },
    readFolder: (name: string) => {
      const folder = folders.openFolder(name);

      return names.map((file) => ({
        name: file,
        bytes: new Uint8Array(folder.files.readBytes(file)),
      }));
    },
    makeCopy: (files: ReadonlyArray<{ name: string; bytes: Uint8Array }>) => {
      const calls = openCalls(files);

      return calls.makeCopy(files.find((file) => file.name === 'features.db')?.bytes);
    },
    loadSave: async (file: Blob) => {
      const answer = await openCalls([]).loadSave(file);

      const folder = folders.readCurrent();

      assert.ok(folder !== null);

      return { answer, folder };
    },
  };
}

test('it takes a save with a fight open to another device, with its goods and nothing that plays on', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.run({ kind: 'start-fight', device: 'laptop', place: 0 });

  const before = await ctx.world.read();

  const live = ctx.world.readTables('game');

  const file = await ctx.makeCopy(ctx.readLive());
  const loaded = await ctx.loadSave(file);
  const game = await ctx.openGame(loaded.folder);

  const avatarID = ctx.world.avatarID;

  const issued = await game.calls.createSignInNumber(ctx.player);

  const taken = await game.calls.takeDevice(ctx.player, {
    deviceID: 'another browser',
    signInNumber: issued.signInNumber,
    histories: [],
  });

  const avatar = await game.calls.openAvatar(ctx.player, {
    avatarID,
    deviceID: 'another browser',
    unsentIDs: [],
  });

  const goods = await game.calls.readGoods(ctx.player, { avatarID, afterID: null });
  const rest = await ctx.world.rest();

  await game.stop();

  expect(live['play_avatars']).toMatchObject([{ open_entry_id: expect.toBeString() }]);
  expect(loaded.answer).toStrictEqual({ kind: 'loaded' });
  expect(taken.kind).toBe('taken');

  expect(avatar).toMatchObject({
    kind: 'opened',
    openStage: null,
    core: { openStage: null },
    news: { isHeld: false },
  });

  expect(goods).toMatchObject({ gear: before.player.goods.gear });

  // the game that it was copied from plays on
  expect(rest).toStrictEqual([]);
});

test('it pays a fight in the copy that the game had stored and not yet paid', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });
  await ctx.run({ kind: 'earn-pay' });

  const live = ctx.readLive();
  const delivered = ctx.world.deliveries.length;

  await ctx.run({ kind: 'earn-pay' });

  const paid = await ctx.world.read();
  const folder = await ctx.writeFolder(live);

  // it stores what the device sends, and never gets to a proof
  const game = await ctx.openGame(folder.name, {
    fightsAtOnce: 1,
    play: () => Promise.resolve({ kind: 'busy' }),
    playChains: () => Promise.resolve({ kind: 'match' }),
  });

  for (const delivery of ctx.world.deliveries.slice(delivered)) {
    await game.calls.deliver(ctx.player, delivery.input);
  }

  const avatarID = ctx.world.avatarID;
  const goodsSent = { avatarID, afterID: null };

  const unpaid = await game.calls.readGoods(ctx.player, goodsSent);

  await game.stop();

  const stored = ctx.readFolder(folder.name);

  const file = await ctx.makeCopy(stored);
  const loaded = await ctx.loadSave(file);
  const opened = await ctx.openGame(loaded.folder);
  const goods = await opened.calls.readGoods(ctx.player, goodsSent);
  const [avatar] = await opened.calls.listAvatars(ctx.player);

  await opened.stop();

  // each pay raises the change number, whatever it drops
  const pay = {
    gear: paid.player.goods.gear,
    account: { changeNumber: paid.player.goods.account.changeNumber },
  };

  expect(unpaid).not.toMatchObject(pay);
  expect(goods).toMatchObject(pay);
  expect(avatar).toMatchObject({ avatarID });
});

test('it lets one device take a loaded save twice, as after a lost reply', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });
  await ctx.run({ kind: 'earn-pay' });

  const file = await ctx.makeCopy(ctx.readLive());
  const loaded = await ctx.loadSave(file);
  const game = await ctx.openGame(loaded.folder);

  const sent = { deviceID: 'another browser', histories: [] };

  const first = await game.calls.createSignInNumber(ctx.player);

  // the page never hears this answer
  await game.calls.takeDevice(ctx.player, { ...sent, signInNumber: first.signInNumber });

  const second = await game.calls.createSignInNumber(ctx.player);

  const taken = await game.calls.takeDevice(ctx.player, {
    ...sent,
    signInNumber: second.signInNumber,
  });

  const avatar = await game.calls.openAvatar(ctx.player, {
    avatarID: ctx.world.avatarID,
    deviceID: sent.deviceID,
    unsentIDs: [],
  });

  await game.stop();

  expect(taken.kind).toBe('taken');
  expect(avatar.kind).toBe('opened');
});
