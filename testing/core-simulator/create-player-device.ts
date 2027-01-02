import assert from 'node:assert/strict';
import { createDevice } from '@vers/device';
import type {
  Device,
  DeviceStatus,
  GameAnswer,
  GameClient,
  PlayNotice,
  PlayPorts,
  RulesFiles,
} from '@vers/device';
import { createMemoryStorage } from '@vers/device/storage';
import { createObservedPlayStore } from '@vers/device/test-utils/create-observed-play-store';
import type { DeliverInput, DeliverReply, PlayerCalls } from '@vers/play/contract';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { PLAY_FORMAT } from '@vers/rules/contract';
import { LateCallError } from './src/calls/late-call-error.ts';
import type { createClock } from './src/create-clock';
import type { createReplies } from './src/create-replies';
import type { Controls, DeviceName, SavedCommit } from './src/types';

interface Parts {
  readonly accountID: string;
  readonly avatarID: string;
  readonly clock: ReturnType<typeof createClock>;

  // every device of the world adds its saves here
  readonly commits: Array<SavedCommit>;
  readonly controls: Controls;
  readonly faults: ReturnType<typeof createReplies>;
  readonly post: <Value>(run: (client: GameClient) => Promise<GameAnswer<Value>>) => Promise<Value>;
  readonly deliver: (input: DeliverInput) => Promise<DeliverReply>;
  readonly replies: ReadonlyArray<DeliverReply>;
  readonly isInterrupted: () => boolean;
}

interface Tab {
  readonly controller: AbortController;
  readonly done: Promise<unknown>;
  display: Promise<void>;
  visible: ReadonlyArray<PlayNotice>;
  hasEnded: boolean;
}

// One of the player's devices, with its own saves, connection and tab.
export function createPlayerDevice(name: DeviceName, parts: Parts) {
  const avatarID = parts.avatarID;
  const clock = parts.clock;
  const controls = parts.controls;
  const faults = parts.faults;
  const post = parts.post;
  let status: DeviceStatus | null = null;
  let frame: Parameters<PlayPorts['screens']['publishFrame']>[1] | null = null;
  let tab: Tab | undefined;
  let remaining: number | undefined;
  let killedTabs = 0;
  let connected = true;
  let isSignedIn = name === 'laptop';
  let loseReply = false;
  let lostDeliveries = 0;
  let flight: ReturnType<GameClient['deliver']> | undefined;
  const scans: Array<Awaited<ReturnType<PlayerCalls['readRewards']>>> = [];
  const told: Array<PlayNotice> = [];

  const close = async () => {
    if (tab) {
      tab.controller.abort();

      await tab.done;
      await tab.display;

      tab = undefined;
    }
  };

  const abortTab = () => {
    if (tab && !tab.controller.signal.aborted) {
      killedTabs++;

      tab.controller.abort();
    }
  };

  const storage = createMemoryStorage();

  const openStore = (playFormat: number) =>
    createObservedPlayStore(
      (from, write) => {
        parts.commits.push({ device: name, from, write });

        if (remaining !== undefined && --remaining <= 0) {
          remaining = undefined;

          abortTab();
        }
      },
      storage,
      playFormat,
    );

  let store = openStore(PLAY_FORMAT);

  const files = new Map<string, string>();

  const loader = createFakeRulesFiles(files);

  const request = async <T>(send: () => Promise<T>) => {
    if (!connected) {
      return { kind: 'no-answer' as const };
    }

    let value: T;

    try {
      value = await send();
    } catch (error) {
      if (!(error instanceof LateCallError) && !parts.isInterrupted()) {
        throw error;
      }

      return { kind: 'no-answer' as const };
    }

    return faults.answer(value);
  };

  const game: GameClient = {
    createSignInNumber: () => request(() => post((client) => client.createSignInNumber())),
    revealNodes: (input) => request(() => post((client) => client.revealNodes(input))),
    readContent: (input) => request(() => post((client) => client.readContent(input))),
    readRecords: (input) => request(() => post((client) => client.readRecords(input))),
    readRulesFile: (input) => request(() => post((client) => client.readRulesFile(input))),
    readRewards: (input) => request(() => post((client) => client.readRewards(input))),
    readGoods: (input) => request(() => post((client) => client.readGoods(input))),
    readNames: (input) => request(() => post((client) => client.readNames(input))),
    prepareGear: (input) => request(() => post((client) => client.prepareGear(input))),
    returnGear: (input) => request(() => post((client) => client.returnGear(input))),
    createAvatar: (input) => request(() => post((client) => client.createAvatar(input))),
    listAvatars: () => request(() => post((client) => client.listAvatars())),
    renameAvatar: (input) => request(() => post((client) => client.renameAvatar(input))),
    deleteAvatar: (input) => request(() => post((client) => client.deleteAvatar(input))),
    leaveDevice(input) {
      const send = () => request(() => post((client) => client.leaveDevice(input)));

      return controls.leaveDevice ? controls.leaveDevice(input, send) : send();
    },
    openAvatar(input) {
      const send = () => request(() => post((client) => client.openAvatar(input)));

      return controls.openAvatar ? controls.openAvatar(input, send) : send();
    },
    deliver(input) {
      const send = () => request(() => parts.deliver(input));

      return controls.deliver ? controls.deliver(input, send) : send();
    },
    takeDevice(input) {
      const send = () => request(() => post((client) => client.takeDevice(input)));

      return controls.takeDevice ? controls.takeDevice(input, send) : send();
    },
  };

  const loadRules = controls.load;

  const rulesFiles: RulesFiles = {
    load: loadRules ? (number) => loadRules(() => loader.load(number)) : loader.load,
    async prepare(version) {
      const fileHash = version.fileHash;

      if (!files.has(fileHash)) {
        const answer = await game.readRulesFile({ fileHash });

        if (answer.kind === 'answered') {
          files.set(fileHash, answer.value.source);
        }
      }

      return loader.prepare(version);
    },
  };

  const flush = async (device: Device) => {
    if (flight) {
      await flight;
    }

    await new Promise((resolve) => {
      setImmediate(resolve);
    });

    await device.askForNews();

    const unsent = await store.readUnsent(avatarID);

    assert.equal(unsent.length, 0, JSON.stringify(parts.replies.map((reply) => reply.outcome)));
  };

  const open = async () => {
    assert.ok(!tab);

    const ready = Promise.withResolvers<void>();

    frame = null;
    status = null;

    const controller = new AbortController();

    const show = () => {
      if (!tab || tab.controller !== controller || controller.signal.aborted) {
        return;
      }

      const current = tab;
      const previous = current.display;

      current.display = (async () => {
        await previous;

        const notices = await store.readNotices(parts.accountID);

        if (controller.signal.aborted || current !== tab) {
          return;
        }

        assert.ok(notices.every((shown) => shown.accountID === parts.accountID));

        current.visible = structuredClone(notices);

        for (const notice of current.visible) {
          if (!told.some((shown) => shown.id === notice.id)) {
            told.push(structuredClone(notice));
          }
        }
      })();
    };

    const device = createDevice({
      store,
      clock: { now: clock.now, sleep: clock.sleep, schedule: clock.scheduleWake },
      rulesFiles,
      openGame: () => ({
        ...game,
        async readRewards(input) {
          const result = await game.readRewards(input);

          if (result.kind === 'answered') {
            scans.push(structuredClone(result.value));
          }

          return result;
        },
        async deliver(input) {
          flight = game.deliver(input);

          try {
            const reply = await flight;

            if (
              loseReply &&
              reply.kind === 'answered' &&
              reply.value.outcome.kind === 'landed' &&
              input.links.length > 0
            ) {
              loseReply = false;
              lostDeliveries++;
              connected = false;

              return { kind: 'no-answer' };
            }

            return reply;
          } finally {
            flight = undefined;
          }
        },
      }),
      writer: {
        runAsWriter: (_, run) => run(),
        runIfFree: async (run) => {
          await run();

          return true;
        },
      },
      session: {
        readSession() {
          const session = isSignedIn
            ? {
                accountID: parts.accountID,
                deviceID: name,
                isCurrent: () => !controller.signal.aborted,
              }
            : null;

          return Promise.resolve(session);
        },
      },
      wakes: {
        subscribe: () => {
          ready.resolve();

          return () => {};
        },
      },
      screens: {
        publishFrame(_, value) {
          frame = value;

          show();
        },
        publishChange: show,
        publishFight() {},
        publishStatus(value) {
          if (value.mustUpdate) {
            throw new Error('update requested');
          }

          status = value;

          show();
        },
      },
      faults: {
        recordFault(fire) {
          if (controls.report) {
            controls.report(fire);

            return;
          }

          throw new Error(fire.kind);
        },
      },
    });

    const done = device.run(controller.signal);

    tab = { controller, done, display: Promise.resolve(), visible: [], hasEnded: false };

    const started = tab;

    const end = async () => {
      await done;

      started.hasEnded = true;
    };

    // a device that loses its sign-in to a later one ends before it is ready
    await Promise.race([ready.promise, end()]);

    await new Promise((resolve) => {
      setImmediate(resolve);
    });

    show();

    // another step can close the tab while it opens
    await started.display;

    return device;
  };

  return {
    name,
    scans,
    told,
    visible: () => tab?.visible ?? [],
    frame: () => frame,
    status: () => (tab ? status : null),
    connected: () => connected,
    connect(value: boolean) {
      connected = value;
    },
    isSignedIn: () => isSignedIn,

    // the web session of this device, which a sign-out or a sign-in elsewhere ends
    setSignedIn(value: boolean) {
      isSignedIn = value;
    },
    killedTabs: () => killedTabs,
    killTab(saves: number) {
      if (saves === 0) {
        abortTab();
      } else {
        remaining = saves;
      }
    },
    isOpen: () => tab !== undefined,
    killed: () => tab?.controller.signal.aborted === true,

    // the device stopped by itself, as it does when it is signed out
    hasEnded: () => tab?.hasEnded === true,

    // waits until the tab shows every notice it has
    showLast: async () => {
      await tab?.display;
    },
    loseNextReply: () => {
      loseReply = true;
    },
    lostDeliveries: () => lostDeliveries,
    request,
    unsent: () => store.readUnsentSummary(parts.accountID),
    get store() {
      return store;
    },

    // opens the same saves again as an app whose play has a newer format
    raiseFormat() {
      store = openStore(PLAY_FORMAT + 1);
    },
    files,
    loader,
    open,
    close,
    flush,
  };
}

export type PlayerDevice = ReturnType<typeof createPlayerDevice>;
