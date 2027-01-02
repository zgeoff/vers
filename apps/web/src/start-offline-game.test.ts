import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFeatures } from '@vers/feature';
import type { FeatureCalls, ListedFeature } from '@vers/feature';
import { featuresShape } from '@vers/feature/tables';
import {
  createFeaturesLink,
  createGameCalls,
  createPageClient,
  openGamePeer,
  systemClock,
} from '@vers/link-worker';
import { soloFeatures } from '@vers/local-game/feature-list';
import { createDiskFolders } from '@vers/local-game/test-utils';
import type { CallsToGame, PlayerCalls } from '@vers/play/contract';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-test/bun';
import { startOfflineFeatures } from './start-offline-features';
import { startOfflineGame } from './start-offline-game';

type GameCalls = Pick<
  PlayerCalls,
  'createAvatar' | 'createSignInNumber' | 'listAvatars' | 'openAvatar' | 'takeDevice'
>;

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-offline-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const probe: ListedFeature = {
    id: 'probe',
    create: () => ({
      names: ['countGear'],
      serve: async (_player, _sent, goods) => {
        const gear = await goods.listGear(null);

        return { kind: 'answered', answer: gear.length };
      },
    }),
  };

  const openWorkers = (save: string) => {
    const gamePage = new MessageChannel();
    const featuresPage = new MessageChannel();
    const peers = new MessageChannel();

    const files = {
      open: (name: string) => openBunEngine(join(folder, `${save}-${name}`)),
      readBytes: (name: string) => readFileSync(join(folder, `${save}-${name}`)),
    };

    const folders = createDiskFolders(mkdtempSync(join(folder, 'saves-')));

    const page = createPageClient<GameCalls>(gamePage.port1, {
      createAvatar: true,
      createSignInNumber: true,
      listAvatars: true,
      openAvatar: true,
      takeDevice: true,
    });

    const features = createPageClient<FeatureCalls>(featuresPage.port1, { call: true });

    gamePage.port1.postMessage({ kind: 'features-port' }, [peers.port1]);

    return {
      page,
      features,
      countGear: (avatarID: string) =>
        features.call({ feature: 'probe', name: 'countGear', avatarID, input: null }),
      startProbe: async () => {
        const peer = await openGamePeer(peers.port2);

        const opened = openFile(files.open(featuresShape.name), featuresShape);

        assert.ok(opened.kind === 'opened');

        return startFeatures({
          link: createFeaturesLink({
            pagePort: featuresPage.port2,
            accountID: peer.accountID,
            release: 'build-1',
          }),
          file: opened.file,
          game: createGameCalls<CallsToGame>(peer, {
            openLedger: true,
            openAvatarLedger: true,
            readCompletion: true,
            readReports: true,
            readAccountID: true,
            readAvatarID: true,
            readItemContent: true,
          }),
          features: [probe],
          clock: systemClock,
          reportError: () => {},
        });
      },
      startListed: () =>
        startOfflineFeatures({
          files,
          pagePort: featuresPage.port2,
          gamePort: peers.port2,
          release: 'build-1',
        }),
      startGame: () =>
        startOfflineGame({ files, folders, pagePort: gamePage.port2, release: 'build-1' }),
      closePorts: () => {
        for (const port of [gamePage.port1, featuresPage.port1, peers.port2]) {
          port.close();
        }
      },
    };
  };

  const startSave = async (save: string, start: 'startListed' | 'startProbe' = 'startProbe') => {
    const workers = openWorkers(save);

    const [features, game] = await Promise.all([workers[start](), workers.startGame()]);

    const stop = async () => {
      await features.stop();
      await game.stop();

      workers.closePorts();
    };

    const makeAvatar = async (name: string) => {
      const made = await workers.page.createAvatar({ name, way: 'self-found', requestID: name });

      assert.ok(made.kind === 'answered' && made.value.kind === 'created');

      return made.value.avatar.avatarID;
    };

    const readHistory = async (deviceID: string, avatarID: string) => {
      const opened = await workers.page.openAvatar({ avatarID, deviceID, unsentIDs: [] });

      assert.ok(opened.kind === 'answered' && opened.value.kind === 'opened');

      return opened.value.historyID;
    };

    return { ...workers, stop, makeAvatar, readHistory };
  };

  return {
    openWorkers,
    startSave,
    writeNewerFeatures: (save: string) => {
      const file = openBunEngine(join(folder, `${save}-features.db`));

      file.all('PRAGMA user_version = 999', []);
      file.close();
    },
    copyDetached: (from: string, to: string) => {
      for (const name of ['game.db', 'save.db', 'features.db']) {
        copyFileSync(join(folder, `${from}-${name}`), join(folder, `${to}-${name}`));
      }

      const copy = openBunEngine(join(folder, `${to}-game.db`));

      copy.all('UPDATE play_writers SET device_id = NULL', []);
      copy.close();
    },
  };
}

test('it starts both workers on a new save with the features that the app lists', async () => {
  const ctx = setupTest();

  const save = await ctx.startSave('one', 'startListed');

  onTestFinished(save.stop);

  const avatars = await save.page.listAvatars();
  const unlisted = await save.countGear('avatar-1');

  expect({ avatars, unlisted }).toStrictEqual({
    avatars: { kind: 'answered', value: [] },
    unlisted: { kind: 'answered', value: { kind: 'no-such-call' } },
  });
});

test.skipIf(!Object.values<{ id: string }>(soloFeatures).some((feature) => feature.id === 'shop'))(
  'it lets the listed shop serve an avatar that the game made for the same save',
  async () => {
    const ctx = setupTest();

    const save = await ctx.startSave('one', 'startListed');

    onTestFinished(save.stop);

    const avatarID = await save.makeAvatar('Heron');

    const offers = await save.features.call({
      feature: 'shop',
      name: 'listOffers',
      avatarID,
      input: { afterID: null },
    });

    expect(offers).toStrictEqual({
      kind: 'answered',
      value: { kind: 'answered', answer: { offers: [], nextID: null } },
    });
  },
);

test('it keeps the game usable when the features file comes from a newer app', async () => {
  const ctx = setupTest();

  const first = await ctx.startSave('one', 'startListed');
  const avatarID = await first.makeAvatar('Heron');

  await first.stop();

  ctx.writeNewerFeatures('one');

  const workers = ctx.openWorkers('one');

  const [features, game] = await Promise.allSettled([workers.startListed(), workers.startGame()]);

  onTestFinished(async () => {
    if (game.status === 'fulfilled') {
      await game.value.stop();
    }

    workers.closePorts();
  });

  const avatars = await workers.page.listAvatars();

  expect({ features, avatars }).toMatchObject({
    features: { status: 'rejected', reason: { message: 'newer' } },
    avatars: { kind: 'answered', value: [{ avatarID }] },
  });
});

test('it lets a feature serve an avatar that the game made for the same save', async () => {
  const ctx = setupTest();

  const save = await ctx.startSave('one');

  onTestFinished(save.stop);

  const avatarID = await save.makeAvatar('Heron');
  const gear = await save.countGear(avatarID);

  expect(gear).toStrictEqual({ kind: 'answered', value: { kind: 'answered', answer: 0 } });
});

test('it serves the same avatar after both workers reopen the save', async () => {
  const ctx = setupTest();

  const first = await ctx.startSave('one');
  const avatarID = await first.makeAvatar('Heron');

  await first.stop();

  const again = await ctx.startSave('one');

  onTestFinished(again.stop);

  const listed = await again.page.listAvatars();
  const gear = await again.countGear(avatarID);

  expect(listed).toMatchObject({ kind: 'answered', value: [{ avatarID, name: 'Heron' }] });
  expect(gear).toStrictEqual({ kind: 'answered', value: { kind: 'answered', answer: 0 } });
});

test('it refuses a feature call for an avatar of another save', async () => {
  const ctx = setupTest();

  const other = await ctx.startSave('two');

  onTestFinished(other.stop);

  const avatarID = await other.makeAvatar('Heron');
  const save = await ctx.startSave('one');

  onTestFinished(save.stop);

  const gear = await save.countGear(avatarID);

  expect(gear).toStrictEqual({ kind: 'answered', value: { kind: 'no-such-avatar' } });
});

test('it holds a feature call until the game worker gives the saved account', async () => {
  const ctx = setupTest();
  const workers = ctx.openWorkers('one');
  const order: Array<string> = [];

  const asking = async () => {
    const unlisted = await workers.countGear('avatar-1');

    order.push('features answered');

    return unlisted;
  };

  const unlisted = asking();
  const starting = workers.startListed();

  const game = await workers.startGame();

  order.push('game started');

  const features = await starting;

  onTestFinished(async () => {
    await features.stop();
    await game.stop();

    workers.closePorts();
  });

  const answer = await unlisted;

  expect(answer).toStrictEqual({ kind: 'answered', value: { kind: 'no-such-call' } });
  expect(order).toStrictEqual(['game started', 'features answered']);
});

test('it gives every avatar of a detached copy one new history, and leaves the source alone', async () => {
  const ctx = setupTest();

  const source = await ctx.startSave('source');

  const avatarIDs = [await source.makeAvatar('Heron'), await source.makeAvatar('Egret')];

  const issued = await source.page.createSignInNumber();

  assert.ok(issued.kind === 'answered');

  const signInNumber = issued.value.signInNumber;

  await source.page.takeDevice({ deviceID: 'old', signInNumber, histories: [] });

  const before = await Promise.all(avatarIDs.map((id) => source.readHistory('old', id)));

  await source.stop();

  ctx.copyDetached('source', 'copy');

  const copy = await ctx.startSave('copy');

  onTestFinished(copy.stop);

  const next = await copy.page.createSignInNumber();

  assert.ok(next.kind === 'answered');

  const ticket = { deviceID: 'new', signInNumber: next.value.signInNumber, histories: [] };

  const taken = await copy.page.takeDevice(ticket);
  const after = await Promise.all(avatarIDs.map((id) => copy.readHistory('new', id)));
  const repeated = await copy.page.takeDevice(ticket);
  const later = await Promise.all(avatarIDs.map((id) => copy.readHistory('new', id)));
  const gear = await copy.countGear(avatarIDs[1] ?? '');
  const reopened = await ctx.startSave('source');

  onTestFinished(reopened.stop);

  const kept = await Promise.all(avatarIDs.map((id) => reopened.readHistory('old', id)));

  expect({ taken, repeated }).toMatchObject({
    taken: { kind: 'answered', value: { kind: 'taken' } },
    repeated: { kind: 'answered', value: { kind: 'taken' } },
  });

  expect(new Set([...before, ...after]).size).toBe(4);
  expect({ later, kept }).toStrictEqual({ later: after, kept: before });
  expect(gear).toMatchObject({ kind: 'answered', value: { kind: 'answered' } });
});

test('it lets a second device take the save over from the first', async () => {
  const ctx = setupTest();

  const save = await ctx.startSave('one');

  onTestFinished(save.stop);

  await save.makeAvatar('Heron');

  const first = await save.page.createSignInNumber();

  assert.ok(first.kind === 'answered');

  await save.page.takeDevice({
    deviceID: 'old',
    signInNumber: first.value.signInNumber,
    histories: [],
  });

  const second = await save.page.createSignInNumber();

  assert.ok(second.kind === 'answered');

  const answer = await save.page.takeDevice({
    deviceID: 'new',
    signInNumber: second.value.signInNumber,
    histories: [],
  });

  expect(answer).toStrictEqual({
    kind: 'answered',
    value: { kind: 'taken', timeLeftMs: null, restoredToMs: null },
  });
});
