import * as rules from '@vers/rules';
import { buildContent } from '@vers/rules/fixtures';
import { createMemoryStorage } from '../store/create-memory-storage';
import { createPlayStore } from '../store/create-play-store';
import type { PlayPorts } from '../types';

type HostPorts = Omit<PlayPorts, 'screens'>;

// The ports of a device that has avatar `a` of the account `owner` saved, and a game that answers
// a sign-in and nothing else.
export function createHostScenario() {
  const storage = createMemoryStorage();
  const store = createPlayStore(storage);
  let time = 1_000_000;
  let accountID: string | null = 'owner';

  const readSession = () => {
    const own = accountID;

    if (own === null) {
      return Promise.resolve(null);
    }

    return Promise.resolve({
      accountID: own,
      deviceID: 'local',
      isCurrent: () => accountID === own,
    });
  };

  const ports: HostPorts = {
    store,
    app: { requestUpdate: () => {} },
    rulesFiles: {
      prepare: () => Promise.resolve({ kind: 'ready' }),
      load: () => Promise.resolve({ kind: 'loaded', rules }),
    },
    faults: {
      recordFault: () => {
        throw new Error('unexpected fault');
      },
    },
    session: { readSession },
    clock: {
      now: () => time,
      schedule: (fire) => {
        const timer = setTimeout(fire, 1);

        return () => {
          clearTimeout(timer);
        };
      },
      sleep: () => Promise.resolve(),
    },
    wakes: { subscribe: () => () => {} },
    writer: { runAsWriter: (_signal, run) => run() },
    game: {
      createSignInNumber: () => Promise.resolve({ kind: 'answered', value: { signInNumber: 1 } }),
      takeDevice: () =>
        Promise.resolve({
          kind: 'answered',
          value: { kind: 'taken', timeLeftMs: null, restoredToMs: null },
        }),
      openAvatar: readOffline,
      readRecords: readOffline,
      revealNodes: readOffline,
      readContent: readOffline,
      readRulesFile: readOffline,
      readRewards: readOffline,
      readGoods: readOffline,
      createAvatar: readOffline,
      listAvatars: readOffline,
      renameAvatar: readOffline,
      deleteAvatar: readOffline,
      leaveDevice: readOffline,
      deliver: readOffline,
    },
  };

  const seed = async () => {
    await store.writeSignIn({
      accountID: 'owner',
      signInNumber: 1,
      nowMs: time,
      timeLeftMs: null,
      bases: [
        {
          identity: {
            accountID: 'owner',
            avatarID: 'a',
            name: 'Sage',
            historyID: 'h',
            historyAfterID: null,
            way: 'trade',
            mapSeed: 1,
          },
          play: {
            core: null,
            tipEntryID: null,
            lastLinkID: null,
            playedUntilMs: time,
            openStage: null,
            plan: null,
          },
          sent: {
            lastStoredID: null,
            newsAtMs: time,
            endedBy: null,
            planNumber: 0,
            news: {
              settledID: null,
              isHeld: false,
              askAgainMs: null,
              marks: [],
              versions: [
                {
                  number: 7,
                  contentVersion: 'one',
                  fileHash: 'file',
                  lowestAppNumber: 1,
                  goodForMs: 1_000_000_000,
                },
              ],
              timeLeftMs: null,
            },
          },
          records: [],
          steps: [],
          notices: [],
        },
      ],
      kept: [],
      notices: [],
    });

    await store.writeContent('one', buildContent());

    await store.writeFacts(
      'a',
      ['0_0', '3_3'].map((id) => ({
        kind: 'revealed-node',
        id,
        seed: '000102030405060708090a0b0c0d0e0f',
        contentsRoll: 7,
      })),
    );

    await store.writePlaying('owner', 'a');
  };

  return {
    ports,

    // the same save on a disk that is full for as long as isFull says so
    openStore: (isFull: () => boolean) =>
      createPlayStore({
        read: storage.read,
        change: (step, canCommit) =>
          isFull() ? Promise.reject(new Error('disk full')) : storage.change(step, canCommit),
      }),
    seed,
    signInAs: (id: string | null) => {
      accountID = id;
    },
    advance: (durationMs: number) => {
      time += durationMs;
    },
    readAbsence: async () => {
      const avatar = await store.readAvatar('a');

      return avatar?.summary.absence;
    },
  };
}

function readOffline() {
  return Promise.resolve({ kind: 'no-answer' } as const);
}
