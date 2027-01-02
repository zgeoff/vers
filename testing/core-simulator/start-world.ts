import assert from 'node:assert/strict';
import { metrics } from '@opentelemetry/api';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import type { TokenUse } from '@vers/caller';
import type { GameAnswer, GameClient } from '@vers/device';
import type { DeliverInput, DeliverReply, PlayerCalls, Reward } from '@vers/play/contract';
import { createFeatureCall } from './create-feature-call';
import { createPlayerDevice } from './create-player-device';
import { readGameCall } from './src/calls/read-game-call.ts';
import { createClock } from './src/create-clock';
import { createReplies } from './src/create-replies';
import { openProcessHome } from './src/processes/open-process-home';
import type { Controls, DeviceName, SavedCommit } from './src/types';
import { startServices } from './start-services';

export type { Controls } from './src/types';

export type World = Awaited<ReturnType<typeof startWorld>>;

export async function startWorld(seed = 1, controls: Controls = {}) {
  let state = seed;

  const random = (size: number) =>
    Uint8Array.from({ length: size }, () => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;

      return state >>> 24;
    });

  const deliveries: Array<{ input: DeliverInput; reply: DeliverReply }> = [];

  const provider = new MeterProvider();

  assert.ok(metrics.setGlobalMeterProvider(provider));

  const running: Array<{ stop: () => void | Promise<void> }> = [];
  const tabs: Array<{ close: () => Promise<void> }> = [];

  const stop = async () => {
    try {
      for (const tab of tabs) {
        await tab.close();
      }
    } finally {
      for (const part of running.toReversed()) {
        await part.stop();
      }

      metrics.disable();

      await provider.shutdown();
    }
  };

  try {
    const place = controls.hasProcesses === true ? await openProcessHome(seed) : undefined;

    if (place) {
      running.push(place);
    }

    const clock = createClock(1_700_000_000_000, place?.clock);

    const services = await startServices(clock, random, running, {
      ...controls,
      home: place?.home,
    });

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

    // opens the avatar as the device that holds the account
    const readOpened = async () => {
      const deviceID = services.readAvatarRow(id).deviceID ?? 'laptop';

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

    const commits: Array<SavedCommit> = [];
    const faults = createReplies();

    const startDevice = (deviceID: DeviceName) => {
      const device = createPlayerDevice(deviceID, {
        accountID: services.session.accountID,
        avatarID: id,
        clock,
        commits,
        controls,
        faults,
        post,
        deliver: deliverLinks,
        replies,
        isInterrupted: services.interrupted,
      });

      tabs.push(device);

      return device;
    };

    const laptop = startDevice('laptop');
    const phone = startDevice('phone');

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

    // what the player did at each device, which explains the play that is never paid
    const signIns: Array<DeviceName> = ['laptop'];
    const signedAway: Array<string> = [];

    return {
      accountID: services.session.accountID,
      laptop,
      phone,
      signIns,
      signedAway,
      callFeature: createFeatureCall(services, id),
      burnItem: (itemID: string) => services.burnItem(id, itemID),
      createSecondAvatar: () => createAvatar('Ash'),
      proofs: services.proofs,
      wrongProofs: services.wrongProofs,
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
      connected: laptop.connected,

      // how often each planted fault has struck, which can be long after the step that planted it
      strikes: () => ({
        'lose-reply': faults.lostReplies(),
        'delay-reply': faults.delays(),
        'lose-delivery-reply': laptop.lostDeliveries() + phone.lostDeliveries(),
        'kill-tab': laptop.killedTabs() + phone.killedTabs(),
        'kill-service': services.crashes(),
      }),
      killTab: (saves: number) => {
        laptop.killTab(saves);
      },
      killed: laptop.killed,
      killService: services.kill,
      replaceKeyRoot: services.replaceKeyRoot,
      releaseContent: services.releaseContent,
      releaseRules: services.releaseRules,
      readContentStore: services.readContentStore,
      async wipeAvatars() {
        await laptop.close();
        await phone.close();
        await services.wipeAvatars();

        laptop.raiseFormat();
        phone.raiseFormat();
      },
      reveal: (nodeIDs: ReadonlyArray<string>) =>
        post((client) => client.revealNodes({ avatarID: id, nodeIDs })),
      restarts: services.restarts,
      recover: services.recover,
      armReply: faults.armReply,
      disarmDelay: faults.disarmDelay,
      reply: laptop.request,
      delayed: faults.delayed,
      waitForDelay: faults.waitForDelay,
      releaseReply: faults.releaseReply,
      deliver: deliverLinks,
      callGame: post,
      loseNextReply: laptop.loseNextReply,
      lostReplies: () => laptop.lostDeliveries() + phone.lostDeliveries() + faults.lostReplies(),
      frame: laptop.frame,
      checkObservations: services.checkObservations,
      unexplainedGoods: services.unexplainedGoods,
      batches: services.batches,
      reports: services.reports,
      accepted: services.accepted,
      settlements: services.settlements,
      advanceRetry: services.advanceRetry,
      scan,
      now: clock.now,
      status: laptop.status,
      goods: (afterID: string | null = null) =>
        post((client) => client.readGoods({ avatarID: id, afterID })),
      unsent: laptop.unsent,
      scans: laptop.scans,
      commits,
      visible: laptop.visible,
      told: laptop.told,
      rewards: () => post((client) => client.readRewards({ avatarID: id, cursor: null })),
      loader: laptop.loader,
      open: laptop.open,
      close: laptop.close,
      stop,
      flush: laptop.flush,
      id,
      get store() {
        return laptop.store;
      },
      files: laptop.files,
      calls,
      replies,
      connect: (value: boolean) => {
        laptop.connect(value);
      },
      advance: clock.jump,
      passTime: clock.advance,
      isCalling: services.isCalling,
      read: readOpened,

      // what the game's own file says of the avatar, which no device has to hold
      readRow: () => services.readAvatarRow(id),
      findEngine: services.findEngine,
      saveEngine: services.saveEngine,
      fights: services.fights,
      holds: services.holds,
      faults: services.faults,
    };
  } catch (error) {
    await stop();

    throw error;
  }
}
