import type { DeviceLink, ShownAvatar, ShownItem } from '@vers/device-contract';

interface StubDeviceOptions extends Partial<Omit<DeviceLink, 'server' | 'watch'>> {
  readonly server?: Partial<DeviceLink['server']>;
}

const NO_ANSWER = { kind: 'no-answer' } as const;

// A device with one saved avatar and no connection. A test scripts the calls that it is about, and
// sends what the device would say to each page that watches.
export function createStubDevice(avatar: ShownAvatar, options: StubDeviceOptions = {}) {
  const watchers = new Set<(item: ShownItem) => void>();

  const { server, ...calls } = options;
  let saved = avatar;

  const send = (item: ShownItem) => {
    for (const watcher of watchers) {
      watcher(item);
    }
  };

  const device: DeviceLink = {
    listAvatars: () =>
      Promise.resolve([
        {
          avatarID: saved.identity.avatarID,
          name: saved.identity.name,
          way: saved.identity.way,
          level: 1,
        },
      ]),
    readAvatar: () => Promise.resolve(saved),
    readContent: () =>
      Promise.resolve({
        contentVersion: '1',
        activities: [
          { activityID: 'map-fight', title: 'Clear the waves', stages: 1 },
          { activityID: 'map-holdout', title: 'Hold out', stages: 3 },
        ],
        titles: [
          { kind: 'enemy', name: 'wolf', title: 'Grey wolf' },
          { kind: 'rarity', name: 'common', title: 'Common' },
          { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
          { kind: 'counted', name: 'gold', title: 'gold' },
          { kind: 'counted', name: 'wolf-claw', title: 'wolf claw' },
        ],
        stats: [{ stat: 'fight/damage', title: 'damage', unit: 'points' }],
        effects: [{ effectID: 'burning', title: 'Burning', kind: 'debuff' }],
        skills: [
          {
            skillID: 'weapon',
            title: 'Swing',
            leastMilli: 10_000,
            mostMilli: 20_000,
            attackMs: 1250,
          },
          {
            skillID: 'heavy',
            title: 'Heavy swing',
            leastMilli: 28_000,
            mostMilli: 48_000,
            attackMs: 2500,
          },
        ],
        slots: [{ slot: 'weapon', title: 'Weapon', takes: ['sword'] }],
      }),
    readMap: () => Promise.resolve([]),
    readNotices: () => Promise.resolve([]),
    readUnsent: () =>
      Promise.resolve({ accountID: saved.identity.accountID, fights: 0, playedMs: 0 }),
    setVisible: () => Promise.resolve(),
    chooseAvatar: () => Promise.resolve({ kind: 'chosen' }),
    startStage: () => Promise.resolve({ kind: 'written' }),
    leaveStage: () => Promise.resolve({ kind: 'written' }),
    endRun: () => Promise.resolve({ kind: 'written' }),
    setAtBreak: () => Promise.resolve({ kind: 'saved' }),
    writeChoice: () => Promise.resolve({ kind: 'written' }),
    prepareGear: () => Promise.resolve({ kind: 'ready' }),
    releaseGear: () => Promise.resolve({ kind: 'saved' }),
    setAfterDefeat: () => Promise.resolve({ kind: 'saved' }),
    signIn: () => Promise.resolve({ kind: 'signed-in' }),
    signOut: () => Promise.resolve({ kind: 'signed-out' }),
    sendAll: () => Promise.resolve(NO_ANSWER),
    askForNews: () => Promise.resolve(),
    acknowledgeCloses: () => Promise.resolve({ kind: 'saved' }),
    dismissNotice: () => Promise.resolve({ kind: 'saved' }),
    ...calls,
    server: {
      listAvatars: () => Promise.resolve(NO_ANSWER),
      createAvatar: () => Promise.resolve(NO_ANSWER),
      renameAvatar: () => Promise.resolve(NO_ANSWER),
      deleteAvatar: () => Promise.resolve(NO_ANSWER),
      readRewards: () => Promise.resolve(NO_ANSWER),
      readGoods: () => Promise.resolve(NO_ANSWER),
      readNames: () => Promise.resolve(NO_ANSWER),
      callFeature: () => Promise.resolve(NO_ANSWER),
      signYes: () => Promise.resolve(NO_ANSWER),
      ...server,
    },
    watch: async function* watch(_input, signal) {
      const queue: Array<ShownItem> = [
        {
          kind: 'status',
          status: {
            mustSignIn: false,
            mustUpdate: false,
            isOffline: false,
            playsUntilMs: null,
            doing: { kind: 'idle' },
          },
        },
      ];

      let wake = Promise.withResolvers<void>();

      const watcher = (item: ShownItem) => {
        queue.push(item);
        wake.resolve();
      };

      const isWatched = () => signal?.aborted !== true;

      const stop = () => {
        wake.resolve();
      };

      watchers.add(watcher);
      signal?.addEventListener('abort', stop);

      while (isWatched()) {
        const item = queue.shift();

        if (item) {
          yield item;
        } else {
          await wake.promise;

          wake = Promise.withResolvers<void>();
        }
      }

      watchers.delete(watcher);
    },
  };

  return {
    device,
    send,

    // another state of the avatar, as the device saves it after each link
    writeSave: (next: ShownAvatar) => {
      saved = next;

      send({ kind: 'changed' });
    },
  };
}
