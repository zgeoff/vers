import { createRouterClient } from '@orpc/server';
import { MAX_REVEAL_BATCH_NODES } from '@vers/contract-activity';
import type { ActivityContract } from '@vers/contract-activity';
import type { Outbox, PlayClient, WorkerMessage } from '@vers/idle-client/headless';
import { WorkerMessageType, createPlayClient } from '@vers/idle-client/headless';
import { createMemoryOutbox } from '@vers/idle-client/memory-outbox';
import { ActivityFailureAction } from '@vers/idle-core';
import { buildSessionSupersededResponse } from '@vers/service-utils/orpc';
import { buildRPCTestClient } from '@vers/test-utils';
import {
  ORIGIN_CELL,
  collectSelectableNodeIDs,
  findCellCoord,
  getHexDistance,
} from '@vers/worldmap-core';
import { ignoreRejection } from '@zgeoff/std';
import type { FakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { P, match } from 'ts-pattern';
import { z } from 'zod';
import type { DeviceName, DeviceNotice, DeviceView, MapAnswer, Trick, TurnedAway } from '../types';
import { SCOPE_TYPE } from './constants';
import type { PlayLedger } from './create-play-ledger';
import { createRequestForger } from './create-request-forger';
import type { RequestForger } from './create-request-forger';
import { createTabStorage } from './create-tab-storage';
import { recordRequest } from './record-request';

export interface DeviceSession {
  readonly id: string;
  readonly token: string;
}

interface SimulatedDeviceOptions {
  readonly avatarID: string;
  readonly avatarSeed: number;
  readonly clock: FakeClock;
  readonly createID: () => string;
  readonly isCurrentSession: (session: Readonly<DeviceSession>) => boolean;
  readonly ledger: PlayLedger;
  readonly name: DeviceName;
  readonly offlineLimitMs: number;

  // what a tab that opens now runs on, which it keeps until it closes
  readonly readTabEngine: () => string;

  // counts the request as unfinished until its answer is back, so no time passes meanwhile
  readonly runRequest: (send: () => Promise<Response>) => Promise<Response>;
  readonly sendToServer: (request: Request) => Promise<Response>;
  readonly signedOutToken: string;
  readonly trace: (line: string) => void;
  readonly updateGenesis: (avatarID: string, nodeIDs: ReadonlyArray<string>) => Promise<void>;
}

interface Tab {
  readonly client: ReturnType<typeof createTabClient>;
  readonly life: { isAlive: boolean };
  readonly play: PlayClient;
  readonly revealed: Set<string>;
}

export interface SimulatedDevice {
  readonly armRefusal: () => void;
  readonly breakStorage: () => void;
  readonly cheat: (trick: Trick) => void;
  readonly chooseAutoRetry: (isOn: boolean) => Promise<void>;
  readonly clearStorage: () => void;
  readonly closeTab: () => void;

  // what was set up to happen on this device and never did
  readonly collectUnspent: () => ReadonlyArray<string>;
  readonly crashTabAfterSaves: (saves: number) => void;
  readonly dismissNotices: () => void;
  readonly isSignedIn: () => boolean;
  readonly lookBeyondMap: () => Promise<MapAnswer>;
  readonly loseNextReply: () => void;
  readonly openTab: () => Promise<void>;
  readonly repeatNextStart: () => void;
  readonly readView: () => Promise<DeviceView>;
  readonly removeUndelivered: () => Promise<void>;

  // an open tab keeps the avatar it has until it is opened again
  readonly setAvatarID: (avatarID: string) => void;
  readonly setConnection: (isOnline: boolean) => Promise<void>;
  readonly setSession: (session: DeviceSession | null) => void;
  readonly startFight: (place: number) => Promise<void>;
  readonly startFightOutOfReach: () => Promise<void>;
  readonly stopFight: () => Promise<void>;
  readonly turnAwayNext: (reason: TurnedAway) => void;
}

// far past anything a new player can see
const UNSEEN_PLACE = '30_30';
const TURNED_AWAY_STATUSES = { busy: 429, down: 503 } as const;
const VIEWPORT = { maxCX: 4, maxCY: 4, minCX: -4, minCY: -4 };

// One browser: storage that outlives its tab, a connection that comes and goes, and the real worker.
export function createSimulatedDevice(options: SimulatedDeviceOptions): SimulatedDevice {
  let avatarID = options.avatarID;
  let nextAvatarID = avatarID;
  const forger = createRequestForger();
  let storage = createObservedOutbox(options, forger);
  let isOnline = true;
  let isStorageBroken = false;
  let session: DeviceSession | null = null;
  let tab: null | Tab = null;
  let savesLeft = Number.POSITIVE_INFINITY;
  let isCrashUnspent = false;
  let knownXP: null | number = null;
  let isNextReplyLost = false;
  let isNextStartRepeated = false;
  let nextTurnedAway: null | TurnedAway = null;
  let clearedPlaces: ReadonlyArray<string> = [];

  const notices = new Set<DeviceNotice>();

  const isSignedIn = (): boolean => session !== null && options.isCurrentSession(session);

  const closeTab = (): void => {
    if (tab === null) {
      return;
    }

    tab.life.isAlive = false;

    tab.play.stop();

    tab = null;
  };

  const sendRequest = async (request: Request, onSuperseded?: () => void): Promise<Response> => {
    const procedure = new URL(request.url).pathname.split('/').at(-1) ?? '';

    if (!isOnline) {
      options.trace(`${options.name} ${procedure} offline`);
      throw new TypeError('fetch failed');
    }

    const turnedAway = nextTurnedAway;

    if (turnedAway !== null) {
      nextTurnedAway = null;

      options.trace(`${options.name} ${procedure} ${turnedAway}`);

      return new Response(null, { status: TURNED_AWAY_STATUSES[turnedAway] });
    }

    if (session !== null && !options.isCurrentSession(session)) {
      options.trace(`${options.name} ${procedure} superseded`);

      // the page's own requests leave it to the worker to find out that the session ended
      if (onSuperseded !== undefined) {
        session = null;

        onSuperseded();
      }

      return buildSessionSupersededResponse();
    }

    // the ledger keeps what was played, whatever the device claims about it
    const body = request.clone();

    const forged = await forger.readRequest(request, procedure);

    const sent = forged.request;

    sent.headers.set('authorization', `Bearer ${session?.token ?? options.signedOutToken}`);

    if (isNextStartRepeated && procedure === 'advanceActivity') {
      isNextStartRepeated = false;

      ignoreRejection(
        options.runRequest(() => options.sendToServer(sent.clone())),
        'the device hears the second answer',
      );
    }

    const response = await options.sendToServer(sent);

    forged.onAnswer(response.status);

    await recordRequest(options.ledger, { body, isAccepted: response.ok, procedure });

    const problem = response.ok ? '' : ` ${await readProblem(response.clone())}`;

    options.trace(
      `${options.name} ${procedure} ${response.status}${problem}${isNextReplyLost ? ' reply lost' : ''}`,
    );

    if (isNextReplyLost) {
      isNextReplyLost = false;
      throw new TypeError('fetch failed');
    }

    return response;
  };

  const handleBroadcast = (message: WorkerMessage): void => {
    match(message)
      .with(
        { type: WorkerMessageType.CheckpointStreamInvalid },
        { outcome: { kind: 'refused' }, type: WorkerMessageType.ActivityEnded },
        () => {
          notices.add('play-refused');
        },
      )
      .with({ type: WorkerMessageType.JournalFailure }, () => {
        notices.add('cannot-save');
      })
      .with({ type: WorkerMessageType.OfflineCapStatus }, (status) => {
        const notice = status.halted ? 'offline-limit-reached' : 'offline-limit-near';

        notices.add(notice);
      })
      .with({ activityID: P.string, type: WorkerMessageType.WriterDisplaced }, () => {
        notices.add('playing-elsewhere');
      })
      .with(
        { status: { kind: 'sim-version-expired' }, type: WorkerMessageType.ResyncStatus },
        () => {
          notices.add('reload-needed');
        },
      )
      .with({ status: { kind: 'avatar-switched' }, type: WorkerMessageType.ResyncStatus }, () => {
        notices.add('other-character-playing');
      })
      .with({ status: { kind: 'unreconstructed' }, type: WorkerMessageType.ResyncStatus }, () => {
        notices.add('cannot-catch-up');
      })
      .otherwise(() => {});
  };

  const readPlaces = async (): Promise<ReadonlyArray<string>> => {
    const starts = await storage.readAllActivityStarts();
    const checkpoints = await storage.readAllQueuedCheckpoints();

    const offlineClears = starts
      .filter((start) =>
        checkpoints.some((row) => row.activityID === start.id && row.payload.type === 'completed'),
      )
      .map((start) => start.scopeID);

    const selectable = collectSelectableNodeIDs(
      options.avatarSeed,
      new Set([...clearedPlaces, ...offlineClears]),
    );

    const places: Array<string> = [];

    for (const nodeID of selectable) {
      if ((await storage.readNodeSeed(avatarID, nodeID)) !== undefined) {
        places.push(nodeID);
      }
    }

    return places.toSorted(
      (left, right) =>
        getOriginDistance(left) - getOriginDistance(right) || (left < right ? -1 : 1),
    );
  };

  // the map screen: it shows what is in sight, and caches each new node for play with no connection
  const updatePlaces = async (current: Tab, nodeIDs: ReadonlyArray<string>): Promise<void> => {
    await mapClient.revealNodes({ avatarID, nodeIDs: [...nodeIDs] });
    await options.updateGenesis(avatarID, nodeIDs);

    const revealed = await mapClient.revealNodes({ avatarID, nodeIDs: [...nodeIDs] });

    await current.client.cacheNodeSeeds({
      avatarID,
      seeds: revealed.nodes,
      stamps: {
        keyVersion: revealed.keyVersion,
        secretRef: revealed.secretRef,
        secretVersion: revealed.secretVersion,
      },
    });

    for (const nodeID of nodeIDs) {
      current.revealed.add(nodeID);
    }
  };

  const updateMap = async (): Promise<void> => {
    const current = tab;

    if (current === null || !isOnline || session === null) {
      return;
    }

    try {
      const map = await mapClient.getRevealedNodes({ avatarID, viewport: VIEWPORT });

      clearedPlaces = map.completedNodeIDs;

      const nodeIDs = map.nodes
        .map((node) => node.id)
        .filter((nodeID) => !current.revealed.has(nodeID));

      for (let start = 0; start < nodeIDs.length; start += MAX_REVEAL_BATCH_NODES) {
        await updatePlaces(current, nodeIDs.slice(start, start + MAX_REVEAL_BATCH_NODES));
      }
    } catch {
      // the map asks again the next time the player looks at it
    }
  };

  const sendMapRequest = (request: Request): Promise<Response> =>
    options.runRequest(() => sendRequest(request));

  const mapClient = buildRPCTestClient<ActivityContract>({
    handle: sendMapRequest,
  });

  const openTab = async (): Promise<void> => {
    closeTab();

    if (avatarID !== nextAvatarID) {
      avatarID = nextAvatarID;
      clearedPlaces = [];
      knownXP = null;
    }

    savesLeft = Number.POSITIVE_INFINITY;

    const life = { isAlive: true };
    const isAlive = (): boolean => life.isAlive;

    const play = createPlayClient({
      bundledEngineHash: options.readTabEngine(),
      clock: options.clock,
      createGameAPI: (hooks) => {
        const sendTabRequest = (request: Request): Promise<Response> =>
          runWhileAlive(isAlive, () =>
            options.runRequest(() =>
              sendRequest(request, () => {
                if (isAlive()) {
                  hooks.onSessionSuperseded();
                }
              }),
            ),
          );

        return buildRPCTestClient<ActivityContract>({ handle: sendTabRequest });
      },
      createID: options.createID,
      createTrace: () => ({ spanID: 'b'.repeat(16), traceID: 'a'.repeat(32) }),
      offlineCapMs: options.offlineLimitMs,
      outbox: createTabStorage(storage, (name, run) =>
        runWhileAlive(isAlive, async () => {
          if (isStorageBroken && name.startsWith('write')) {
            throw new DOMException('the disk is full', 'QuotaExceededError');
          }

          const result = await run();

          if (name.startsWith('write')) {
            savesLeft -= 1;
          }

          if (savesLeft <= 0) {
            isCrashUnspent = false;

            options.trace(`${options.name} tab crashed after ${name}`);

            closeTab();
          }

          return result;
        }),
      ),
      tabs: { broadcast: handleBroadcast },
    });

    const opened: Tab = { client: createTabClient(play), life, play, revealed: new Set() };

    tab = opened;

    if (session !== null) {
      await updateMap();

      await opened.client.reportOnline({ avatarID, claim: true });
    }
  };

  const readFight = async () => {
    const state = tab === null ? undefined : await tab.client.initialize({});

    return state?.liveRun;
  };

  const startFightAt = async (scopeID: string | undefined): Promise<void> => {
    if (tab === null || scopeID === undefined) {
      return;
    }

    const status = await tab.client.startActivity({
      avatarID,
      scopeID,
      scopeType: SCOPE_TYPE,
    });

    options.trace(`${options.name} fight at ${scopeID} ${status.kind}`);

    if (status.kind === 'started') {
      knownXP = status.activity.buildSnapshot.xp;
    }
  };

  return {
    armRefusal: forger.armRefusal,
    breakStorage: () => {
      isStorageBroken = true;
    },
    cheat: forger.armTrick,
    chooseAutoRetry: async (isOn) => {
      await tab?.client.setFailureAction({
        avatarID,
        failureAction: isOn ? ActivityFailureAction.Retry : ActivityFailureAction.Abort,
      });
    },
    clearStorage: () => {
      closeTab();

      storage = createObservedOutbox(options, forger);
      isStorageBroken = false;
      clearedPlaces = [];
    },
    closeTab,
    collectUnspent: () => [
      ...forger.collectUnspent(),
      ...(isNextReplyLost ? ['lose-next-reply'] : []),
      ...(isNextStartRepeated ? ['repeat-next-start'] : []),
      ...(nextTurnedAway === null ? [] : [nextTurnedAway]),
      ...(isCrashUnspent ? ['crash-tab-after-saves'] : []),
    ],
    crashTabAfterSaves: (saves) => {
      savesLeft = saves;
      isCrashUnspent = true;
    },
    dismissNotices: () => {
      invariant(notices.size > 0, 'the player can only dismiss a notice that is there');

      notices.clear();
    },
    isSignedIn,
    lookBeyondMap: async () => {
      const map = await mapClient.getRevealedNodes({ avatarID, viewport: VIEWPORT });

      const asked = [...map.nodes.map((node) => node.id).slice(0, 9), UNSEEN_PLACE];

      const revealed = await mapClient.revealNodes({ avatarID, nodeIDs: asked });

      return { asked, shown: revealed.nodes.map((node) => `${node.nodeID}/${node.genesisSeed}`) };
    },
    loseNextReply: () => {
      isNextReplyLost = true;
    },
    openTab,
    repeatNextStart: () => {
      isNextStartRepeated = true;
    },
    readView: async () => {
      const fight = await readFight();
      const undelivered = await tab?.client.readUndeliveredWork({ avatarIDs: [avatarID] });

      return {
        fightingAt: fight?.scopeID ?? null,
        isOpen: tab !== null,
        isSignedIn: isSignedIn(),
        knownXP,
        notices: [...notices].toSorted(),
        undeliveredFights: undelivered?.activityCount ?? 0,
      };
    },
    removeUndelivered: async () => {
      await tab?.client.removeUndeliveredWork({ avatarIDs: [avatarID] });
    },
    setAvatarID: (next) => {
      nextAvatarID = next;
    },
    setConnection: async (online) => {
      isOnline = online;

      if (tab !== null && online && session !== null) {
        await tab.client.reportOnline({ avatarID, claim: false });

        await updateMap();
      }
    },
    setSession: (next) => {
      session = next;
    },
    startFight: async (place) => {
      if (session === null) {
        return;
      }

      await updateMap();

      const places = await readPlaces();

      await startFightAt(places[place % Math.max(1, places.length)]);
    },
    startFightOutOfReach: async () => {
      const map = await mapClient.getRevealedNodes({ avatarID, viewport: VIEWPORT });

      const reachable = collectSelectableNodeIDs(options.avatarSeed, new Set(map.completedNodeIDs));
      const place = map.nodes.map((node) => node.id).find((nodeID) => !reachable.has(nodeID));

      invariant(tab !== null, 'the cheat plays in an open tab');
      invariant(place !== undefined, 'a new player sees places that no cleared place leads to');

      await updatePlaces(tab, [place]);
      await startFightAt(place);
    },
    turnAwayNext: (reason) => {
      nextTurnedAway = reason;
    },
    stopFight: async () => {
      const fight = await readFight();

      if (tab !== null && fight !== undefined) {
        await tab.client.stopActivity({ activityID: fight.id, avatarID });
      }
    },
  };
}

function createObservedOutbox(options: SimulatedDeviceOptions, forger: RequestForger): Outbox {
  const outbox = createMemoryOutbox();

  return {
    ...outbox,
    writeMintedActivityStart: async (row) => {
      options.ledger.recordFight(row.id, row.scopeID);
      forger.recordFight(row.id);

      await outbox.writeMintedActivityStart(row);
    },
    writeQueuedCheckpoint: async (activityID, entry, advance, playedAtMs) => {
      await outbox.writeQueuedCheckpoint(activityID, entry, advance, playedAtMs);

      options.ledger.recordSaved(options.name, activityID, entry);
    },
  };
}

function createTabClient(play: PlayClient) {
  return createRouterClient(play.router, { context: { close: () => {} } });
}

const ProblemSchema = z.object({
  json: z.object({ code: z.string(), data: z.unknown() }),
});

async function readProblem(response: Response): Promise<string> {
  const body: unknown = await response.json();

  const parsed = ProblemSchema.safeParse(body);

  return parsed.success
    ? `${parsed.data.json.code} ${JSON.stringify(parsed.data.json.data ?? null)}`
    : 'unknown';
}

function getOriginDistance(nodeID: string): number {
  const coord = findCellCoord(nodeID);

  invariant(coord, 'a node ID on the map always names a cell');

  return getHexDistance(coord, ORIGIN_CELL);
}

// a dead tab never hears back from anything it asked for
async function runWhileAlive<T>(isAlive: () => boolean, run: () => Promise<T>): Promise<T> {
  if (!isAlive()) {
    return waitForever();
  }

  try {
    const result = await run();

    return isAlive() ? result : await waitForever<T>();
  } catch (error) {
    if (!isAlive()) {
      return waitForever();
    }

    throw error;
  }
}

function waitForever<T>(): Promise<T> {
  return new Promise<T>(() => {});
}
