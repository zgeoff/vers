import assert from 'node:assert/strict';
import { metrics } from '@opentelemetry/api';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import { APP_NUMBER, createDevice } from '@vers/device';
import type {
  Device,
  DeviceStatus,
  GameClient,
  LinksWrite,
  PlayNotice,
  PlayPoint,
  PlayPorts,
  RulesFiles,
} from '@vers/device';
import { createObservedPlayStore } from '@vers/device/examples';
import type {
  DeliverInput,
  DeliverReply,
  PlayerCalls,
  Proof,
  Replay,
  Reward,
} from '@vers/play/contract';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { createShopCall } from './create-shop-call';
import { sendPlayerCall } from './src/send-player-call.ts';
import { startServices } from './start-services';

type Hook<K extends 'deliver' | 'takeDevice'> = (
  input: Parameters<GameClient[K]>[0],
  send: () => ReturnType<GameClient[K]>,
) => ReturnType<GameClient[K]>;

export interface Controls {
  beforeCloseReply?: (service: 'keys' | 'replay', id: string, kind: string) => Promise<void>;
  takeDevice?: Hook<'takeDevice'>;
  deliver?: Hook<'deliver'>;
  replay?: (
    fight: Parameters<Replay['play']>[0],
    play: () => Promise<Proof>,
  ) => Promise<Proof> | Proof;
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
  const deliveries: Array<{ input: DeliverInput; reply: DeliverReply; live: string | null }> = [];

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
    let now = 1_700_000_000_000;

    const timers = new Map<() => void, number>();

    const clock: PlayPorts['clock'] = {
      now: () => now,
      schedule(fire, delay) {
        timers.set(fire, now + delay);

        return () => {
          timers.delete(fire);
        };
      },
      sleep(delay) {
        return new Promise<void>((resolve) => {
          clock.schedule(resolve, delay);
        });
      },
    };

    const services = await startServices(clock, random, running, controls);

    const scans: Array<Awaited<ReturnType<PlayerCalls['readRewards']>>> = [];
    const calls: Array<string> = [];
    const replies: Array<DeliverReply> = [];

    const post = async <K extends keyof GameClient>(
      name: K,
      ...args: Parameters<GameClient[K]>
    ): Promise<Awaited<ReturnType<PlayerCalls[K]>>> => {
      const token = await services.signer.createToken(services.session);

      const value = await sendPlayerCall(
        { origin: services.GAME_URL, appNumber: APP_NUMBER, token },
        name,
        args,
      );

      calls.push(name);

      return value;
    };

    const readOpened = async () => {
      const live = await post('openAvatar', { avatarID: id, deviceID, unsentIDs: [] });

      assert.equal(live.kind, 'opened');

      return live;
    };

    const deliverLinks = async (input: DeliverInput) => {
      const live = await post('openAvatar', { avatarID: id, deviceID, unsentIDs: [] });
      const reply = await post('deliver', input);

      replies.push(structuredClone(reply));

      deliveries.push(
        structuredClone({ input, reply, live: live.kind === 'opened' ? live.historyID : null }),
      );

      return reply;
    };

    const created = await post('createAvatar', {
      name: 'Sage',
      way: 'trade',
      requestID: crypto.randomUUID(),
    });

    assert.equal(created.kind, 'created');

    const id: string = created.avatar.avatarID;
    const commits: Array<{ from: PlayPoint; write: LinksWrite }> = [];
    let remaining: number | undefined;

    const store = createObservedPlayStore((from, write) => {
      commits.push({ from, write });

      if (remaining !== undefined && --remaining <= 0) {
        remaining = undefined;
        tab?.controller.abort();
      }
    });

    const files = new Map<string, string>();

    const loader = createFakeRulesFiles(files);
    let connected = true;
    let loseReply = false;
    let lostReplies = 0;
    let next: 'lose-reply' | 'delay-reply' | undefined;
    let held: PromiseWithResolvers<void> | undefined;
    let paused = Promise.withResolvers<null>();

    const request = async <T>(send: () => Promise<T>) => {
      if (!connected) {
        return { kind: 'no-answer' as const };
      }

      let value: T;

      try {
        value = await send();
      } catch (error) {
        if (!services.interrupted()) {
          throw error;
        }

        return { kind: 'no-answer' as const };
      }

      const fault = held ? undefined : next;

      if (!held) {
        next = undefined;
      }

      if (fault === 'lose-reply') {
        lostReplies++;

        return { kind: 'no-answer' as const };
      }

      if (fault === 'delay-reply') {
        held = Promise.withResolvers<void>();

        paused.resolve(null);

        await held.promise;
      }

      return { kind: 'answered' as const, value };
    };

    const game: GameClient = {
      createSignInNumber: (...args) => request(() => post('createSignInNumber', ...args)),
      openAvatar: (...args) => request(() => post('openAvatar', ...args)),
      revealNodes: (...args) => request(() => post('revealNodes', ...args)),
      readContent: (...args) => request(() => post('readContent', ...args)),
      readRecords: (...args) => request(() => post('readRecords', ...args)),
      readRulesFile: (...args) => request(() => post('readRulesFile', ...args)),
      readRewards: (...args) => request(() => post('readRewards', ...args)),
      readGoods: (...args) => request(() => post('readGoods', ...args)),
      createAvatar: (...args) => request(() => post('createAvatar', ...args)),
      listAvatars: (...args) => request(() => post('listAvatars', ...args)),
      renameAvatar: (...args) => request(() => post('renameAvatar', ...args)),
      deleteAvatar: (...args) => request(() => post('deleteAvatar', ...args)),
      leaveDevice: (...args) => request(() => post('leaveDevice', ...args)),

      deliver(input) {
        const send = () => request(() => deliverLinks(input));

        return controls.deliver ? controls.deliver(input, send) : send();
      },
      takeDevice(input) {
        const send = () => request(() => post('takeDevice', input));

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
        clock,
        rulesFiles,
        game: {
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
                lostReplies++;
                connected = false;

                return { kind: 'no-answer' };
              }

              return reply;
            } finally {
              flight = undefined;
            }
          },
        },
        writer: { runAsWriter: (_, run) => run() },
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
          publishStatus(value) {
            status = value;

            show();
          },
        },
        app: {
          requestUpdate() {
            throw new Error('update requested');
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

    const scan = async () => {
      const rows: Array<Reward> = [];
      let cursor: string | null = null;

      do {
        const page: Awaited<ReturnType<PlayerCalls['readRewards']>> = await post('readRewards', {
          avatarID: id,
          cursor,
        });

        if (page.kind !== 'page') {
          throw new Error('reward scan interrupted');
        }

        rows.push(...page.rewards);

        cursor = page.nextCursor;
      } while (cursor !== null);

      return rows;
    };

    return {
      shop: createShopCall(services, id, () => connected),
      async createSecondAvatar() {
        const result = await post('createAvatar', {
          name: 'Ash',
          way: 'trade',
          requestID: crypto.randomUUID(),
        });

        assert.equal(result.kind, 'created');

        return result.avatar.avatarID;
      },
      proofs: services.proofs,
      clears: services.clears,
      async records(lastStoredID: string | null) {
        const rows = [];
        let afterID: string | null = null;

        do {
          const page: Awaited<ReturnType<PlayerCalls['readRecords']>> = await post('readRecords', {
            avatarID: id,
            lastStoredID,
            afterID,
          });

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
      killTab(saves: number) {
        if (saves === 0) {
          tab?.controller.abort();
        } else {
          remaining = saves;
        }
      },
      killed: () => tab?.controller.signal.aborted === true,
      killService: services.kill,
      restarts: services.restarts,
      recover: services.recover,
      armReply(fault: 'lose-reply' | 'delay-reply') {
        next = fault;
      },
      reply: request,
      delayed: () => held !== undefined,
      waitForDelay: () => paused.promise,
      releaseReply() {
        held?.resolve();
        held = undefined;
        paused = Promise.withResolvers<null>();
      },
      deliver: deliverLinks,
      loseNextReply: () => {
        loseReply = true;
      },
      lostReplies: () => lostReplies,
      frame: () => frame,
      batches: services.batches,
      reports: services.reports,
      scan,
      now: clock.now,
      status: () => (tab ? status : null),
      goods: (afterID: string | null = null) => post('readGoods', { avatarID: id, afterID }),
      unsent: () => store.readUnsentSummary(services.session.accountID),
      scans,
      commits,
      visible,
      told,
      rewards: () => post('readRewards', { avatarID: id, cursor: null }),
      loader,
      open,
      close,
      stop,
      flush,
      id,
      store,
      files,
      calls,
      replies,
      connect(value: boolean) {
        connected = value;
      },
      advance(delta: number) {
        now += delta;

        for (const [fire, at] of timers) {
          if (at <= now) {
            timers.delete(fire);

            fire();
          }
        }
      },
      read: readOpened,
    };
  } catch (error) {
    await stop();

    throw error;
  }
}
