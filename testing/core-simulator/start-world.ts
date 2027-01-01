import assert from 'node:assert/strict';
import { metrics } from '@opentelemetry/api';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import type { TokenUse } from '@vers/caller';
import { createDevice } from '@vers/device';
import type {
  Device,
  DeviceStatus,
  GameAnswer,
  GameClient,
  LinksWrite,
  PlayNotice,
  PlayPoint,
  PlayPorts,
  RulesFiles,
} from '@vers/device';
import { createObservedPlayStore } from '@vers/device/examples';
import { createMemoryStorage } from '@vers/device/storage';
import type { DeliverInput, DeliverReply, PlayerCalls, Proof, Reward } from '@vers/play/contract';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { PLAY_FORMAT } from '@vers/rules/contract';
import { createFeatureCall } from './create-feature-call';
import { LateCallError } from './src/calls/late-call-error.ts';
import { readGameCall } from './src/calls/read-game-call.ts';
import { createClock } from './src/create-clock';
import { createReplies } from './src/create-replies';
import { startServices } from './start-services';

interface Fight {
  entry: { role: string; id: string };
}

type Hook<K extends 'deliver' | 'leaveDevice' | 'openAvatar' | 'takeDevice'> = (
  input: Parameters<GameClient[K]>[0],
  send: () => ReturnType<GameClient[K]>,
) => ReturnType<GameClient[K]>;

export interface Controls {
  fightsAtOnce?: number;

  // a run that jumps minutes ahead would time out each call in flight, so a test asks for them
  hasDeadlines?: boolean;
  beforeCloseReply?: (service: 'keys' | 'replay', id: string, kind: string) => Promise<void>;
  beforeCall?: (call: string) => Promise<void>;
  takeDevice?: Hook<'takeDevice'>;
  deliver?: Hook<'deliver'>;
  leaveDevice?: Hook<'leaveDevice'>;
  openAvatar?: Hook<'openAvatar'>;
  replay?: (
    fight: Fight,
    play: () => Promise<Response>,
  ) => Promise<Response | Proof> | Response | Proof;
  report?: PlayPorts['faults']['recordFault'];
  load?: (load: () => ReturnType<RulesFiles['load']>) => ReturnType<RulesFiles['load']>;
}

export type World = Awaited<ReturnType<typeof startWorld>>;

export async function startWorld(seed = 1, controls: Controls = {}) {
  let state = seed;

  const random = (size: number) =>
    Uint8Array.from({ length: size }, () => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;

      return state >>> 24;
    });

  let status: DeviceStatus | null = null;
  let frame: Parameters<PlayPorts['screens']['publishFrame']>[1] | null = null;
  const deliveries: Array<{ input: DeliverInput; reply: DeliverReply }> = [];

  const provider = new MeterProvider();

  assert.ok(metrics.setGlobalMeterProvider(provider));

  const running: Array<{ stop: () => void | Promise<void> }> = [];

  let tab:
    | {
        controller: AbortController;
        done: Promise<unknown>;
        display: Promise<void>;
        visible: ReadonlyArray<PlayNotice>;
      }
    | undefined;

  const told: Array<PlayNotice> = [];
  const visible = () => tab?.visible ?? [];

  const close = async () => {
    if (tab) {
      tab.controller.abort();

      await tab.done;
      await tab.display;

      tab = undefined;
    }
  };

  const stop = async () => {
    try {
      await close();
    } finally {
      for (const part of running.toReversed()) {
        await part.stop();
      }

      metrics.disable();

      await provider.shutdown();
    }
  };

  try {
    const clock = createClock(1_700_000_000_000);

    const services = await startServices(clock, random, running, controls);

    const scans: Array<Awaited<ReturnType<PlayerCalls['readRewards']>>> = [];
    const calls: Array<string> = [];
    const replies: Array<DeliverReply> = [];

    const peer = {
      clock,
      origin: services.GAME_URL,
      createToken: (use: TokenUse) => services.signer.createToken(services.session, use),
      send: async (sent: Request) => {
        const call = sent.url.slice(sent.url.lastIndexOf('/') + 1);

        await controls.beforeCall?.(call);

        sent.signal.throwIfAborted();

        const reply = await services.send(sent);

        if (reply.status === 200) {
          calls.push(call);
        }

        return reply;
      },
    };

    const post = <Value>(run: (client: GameClient) => Promise<GameAnswer<Value>>) =>
      readGameCall(peer, run);

    const readOpened = async () => {
      const live = await post((client) =>
        client.openAvatar({ avatarID: id, deviceID, unsentIDs: [] }),
      );

      assert.equal(live.kind, 'opened');

      return live;
    };

    const deliverLinks = async (input: DeliverInput) => {
      const reply = await post((client) => client.deliver(input));

      replies.push(structuredClone(reply));
      deliveries.push(structuredClone({ input, reply }));

      return reply;
    };

    const createAvatar = async (name: string): Promise<string> => {
      const requestID = crypto.randomUUID();

      const created = await post((client) =>
        client.createAvatar({ name, way: 'trade', requestID }),
      );

      assert.ok(created.kind === 'created');

      return created.avatar.avatarID;
    };

    const id = await createAvatar('Sage');

    const commits: Array<{ from: PlayPoint; write: LinksWrite }> = [];
    let remaining: number | undefined;
    let killedTabs = 0;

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
          commits.push({ from, write });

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
    let connected = true;
    let loseReply = false;
    let lostDeliveries = 0;
    const faults = createReplies();

    const request = async <T>(send: () => Promise<T>) => {
      if (!connected) {
        return { kind: 'no-answer' as const };
      }

      let value: T;

      try {
        value = await send();
      } catch (error) {
        if (!(error instanceof LateCallError) && !services.interrupted()) {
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
        const send = () => request(() => deliverLinks(input));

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

    const deviceID = 'laptop';
    let flight: ReturnType<GameClient['deliver']> | undefined;

    const flush = async (device: Device) => {
      if (flight) {
        await flight;
      }

      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      await device.askForNews();

      const unsent = await store.readUnsent(id);

      assert.equal(unsent.length, 0, JSON.stringify(replies.map((reply) => reply.outcome)));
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

          const notices = await store.readNotices(services.session.accountID);

          if (controller.signal.aborted || current !== tab) {
            return;
          }

          assert.ok(notices.every((shown) => shown.accountID === services.session.accountID));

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
          readSession: () =>
            Promise.resolve({
              accountID: services.session.accountID,
              deviceID,
              isCurrent: () => !controller.signal.aborted,
            }),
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

      tab = { controller, done, display: Promise.resolve(), visible: [] };

      const ended = async () => {
        await done;

        throw new Error('device ended before ready');
      };

      await Promise.race([ready.promise, ended()]);

      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      show();

      await tab.display;

      return device;
    };

    // every reward in the order of play, though the game gives the newest first
    const scan = async () => {
      const rows: Array<Reward> = [];
      let cursor: string | null = null;

      do {
        const input: Parameters<GameClient['readRewards']>[0] = { avatarID: id, cursor };

        const page: Awaited<ReturnType<PlayerCalls['readRewards']>> = await post((client) =>
          client.readRewards(input),
        );

        if (page.kind !== 'page') {
          throw new Error('reward scan interrupted');
        }

        rows.push(...page.rewards);

        cursor = page.nextCursor;
      } while (cursor !== null);

      return rows.toReversed();
    };

    return {
      callFeature: createFeatureCall(services, id),
      burnItem: (itemID: string) => services.burnItem(id, itemID),
      createSecondAvatar: () => createAvatar('Ash'),
      proofs: services.proofs,
      clears: services.clears,
      async records(lastStoredID: string | null) {
        const rows = [];
        let afterID: string | null = null;

        do {
          const input: Parameters<GameClient['readRecords']>[0] = {
            avatarID: id,
            lastStoredID,
            afterID,
          };

          const page: Awaited<ReturnType<PlayerCalls['readRecords']>> = await post((client) =>
            client.readRecords(input),
          );

          if (page.kind === 'moved') {
            return null;
          }

          rows.push(...page.records);

          afterID = page.nextID;
        } while (afterID !== null);

        return rows;
      },
      deliveries,
      connected: () => connected,

      // how often each planted fault has struck, which can be long after the step that planted it
      strikes: () => ({
        'lose-reply': faults.lostReplies(),
        'delay-reply': faults.delays(),
        'lose-delivery-reply': lostDeliveries,
        'kill-tab': killedTabs,
        'kill-service': services.restarts.length,
      }),
      killTab(saves: number) {
        if (saves === 0) {
          abortTab();
        } else {
          remaining = saves;
        }
      },
      killed: () => tab?.controller.signal.aborted === true,
      killService: services.kill,
      replaceKeyRoot: services.replaceKeyRoot,
      releaseContent: services.releaseContent,
      readContentStore: services.readContentStore,
      async wipeAvatars() {
        await close();

        await services.wipeAvatars();

        store = openStore(PLAY_FORMAT + 1);
      },
      reveal: (nodeIDs: ReadonlyArray<string>) =>
        post((client) => client.revealNodes({ avatarID: id, nodeIDs })),
      restarts: services.restarts,
      recover: services.recover,
      armReply: faults.armReply,
      disarmDelay: faults.disarmDelay,
      reply: request,
      delayed: faults.delayed,
      waitForDelay: faults.waitForDelay,
      releaseReply: faults.releaseReply,
      deliver: deliverLinks,
      callGame: post,
      loseNextReply: () => {
        loseReply = true;
      },
      lostReplies: () => lostDeliveries + faults.lostReplies(),
      frame: () => frame,
      checkObservations: services.checkObservations,
      unexplainedGoods: services.unexplainedGoods,
      batches: services.batches,
      reports: services.reports,
      accepted: services.accepted,
      settlements: services.settlements,
      advanceRetry: services.advanceRetry,
      scan,
      now: clock.now,
      status: () => (tab ? status : null),
      goods: (afterID: string | null = null) =>
        post((client) => client.readGoods({ avatarID: id, afterID })),
      unsent: () => store.readUnsentSummary(services.session.accountID),
      scans,
      commits,
      visible,
      told,
      rewards: () => post((client) => client.readRewards({ avatarID: id, cursor: null })),
      loader,
      open,
      close,
      stop,
      flush,
      id,
      get store() {
        return store;
      },
      files,
      calls,
      replies,
      connect(value: boolean) {
        connected = value;
      },
      advance: clock.jump,
      passTime: clock.advance,
      isCalling: services.isCalling,
      read: readOpened,
      holds: services.holds,
      faults: services.faults,
    };
  } catch (error) {
    await stop();

    throw error;
  }
}
