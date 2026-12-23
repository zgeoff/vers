import { buildStateFromSeed } from '@vers/game-utils';
import {
  createAvatarRow,
  createMockAvatar,
  createServiceToken,
  createTestUser,
  resolveTestServiceKeyPair,
  seedRemovedUser,
} from '@vers/service-test-utils/bun';
import { ignoreRejection } from '@zgeoff/std';
import { createFakeClock } from '@zgeoff/testing/clock';
import type { CheckAnswer, DeviceName, PlayWorld } from '../types';
import { buildStepKey } from './build-step-key';
import { createAccountPage } from './create-account-page';
import { createMeddler } from './create-meddler';
import { createPlayLedger } from './create-play-ledger';
import { createSimulatedDevice } from './create-simulated-device';
import type { DeviceSession, SimulatedDevice } from './create-simulated-device';
import type { SimulatedServer } from './create-simulated-server';

const MEDDLER_AVATAR_ID = 'avatar_meddler';
const GUEST_AVATAR_ID = 'avatar_guest';
const GUEST_SESSION_ID = 'guest';
const START_MS = Date.UTC(2030, 0, 1);

// one frame of the game loop covers at most this much time, so an answer or a retry lands between
// two moments of play the way it does in a tab that is throttled to one frame a second
const FRAME_MS = 1000;

// turns of the event loop with no request in flight, after which nothing can happen without time
const QUIET_TURNS = 5;

export async function createCurrentCodeWorld(
  server: SimulatedServer,
  avatarSeed: number,

  // two players can share one game, as long as their names differ
  playerName = '',
): Promise<PlayWorld> {
  const avatarID = `avatar_play_simulator${playerName}`;
  const characterIDs = { main: avatarID, spare: `${avatarID}_spare` };
  const db = server.db;
  const clock = createFakeClock({ startMs: START_MS });
  const ledger = createPlayLedger();

  const keyPair = await resolveTestServiceKeyPair();

  // the player's rows take their times from the database clock, which another world may have moved
  await server.setNow(START_MS);

  const created = await createTestUser(db, { password: null });

  const userID = created.user.id;

  await createAvatarRow(db, { id: avatarID, seed: avatarSeed, userId: userID });

  const trace: Array<string> = [];
  let currentSessionID: null | string = null;
  let sessionCount = 0;
  let idCount = 0;
  let unfinishedWork = 0;

  const createToken = (sessionID: string, actingUserID = userID): Promise<string> =>
    createServiceToken({
      actingSessionID: sessionID,
      actingUserID,
      audience: 'service-activity',
      expiresIn: '2h',
      privateKey: keyPair.privateKey,
    });

  const signedOutToken = await createServiceToken({
    audience: 'service-activity',
    expiresIn: '2h',
    privateKey: keyPair.privateKey,
  });

  const accountPage = createAccountPage({
    characterIDs,
    db,
    sendToServer: (request) => server.sendAccountRequest(request, clock.now()),
    token: await createServiceToken({
      actingSessionID: 'account-page',
      actingUserID: userID,
      audience: 'service-avatar',
      expiresIn: '2h',
      privateKey: keyPair.privateKey,
    }),
    userID,
  });

  // a reveal draws a random seed for each new node, so an untouched node gets one from the world's
  // own seed instead
  const updateGenesis = async (ownerID: string, nodeIDs: ReadonlyArray<string>): Promise<void> => {
    for (const nodeID of nodeIDs) {
      const seed = buildStateFromSeed(Bun.hash.xxHash32(`${avatarSeed}/${nodeID}`));

      await db
        .updateTable('activityChains')
        .set({ appendedNextSeed: seed, genesisSeed: seed, verifiedNextSeed: seed })
        .where('avatarId', '=', ownerID)
        .where('scopeId', '=', nodeID)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('activities')
                .select('id')
                .where('avatarId', '=', ownerID)
                .where('scopeId', '=', nodeID),
            ),
          ),
        )
        .execute();
    }
  };

  const runTracked = async <T>(work: () => Promise<T>): Promise<T> => {
    unfinishedWork += 1;

    try {
      return await work();
    } finally {
      unfinishedWork -= 1;
    }
  };

  // a device can claim that more time has passed for it than for the game
  const deviceClocks = {
    laptop: createFakeClock({ startMs: START_MS }),
    phone: createFakeClock({ startMs: START_MS }),
  };

  const createDevice = (name: DeviceName): SimulatedDevice =>
    createSimulatedDevice({
      avatarID,
      avatarSeed,
      clock: deviceClocks[name],
      createID: () => {
        idCount += 1;

        return `${playerName}${name}${idCount}`;
      },
      isCurrentSession: (session) =>
        session.id === currentSessionID || session.id === GUEST_SESSION_ID,
      ledger,
      name,
      offlineLimitMs: server.offlineLimitMs,
      readTabEngine: server.readTabEngine,
      runRequest: runTracked,
      sendToServer: (request) => server.sendRequest(request, clock.now(), `${playerName}/${name}`),
      signedOutToken,
      trace: (line) => {
        trace.push(line);
      },
      updateGenesis: (ownerID, nodeIDs) => runTracked(() => updateGenesis(ownerID, nodeIDs)),
    });

  const devices = { laptop: createDevice('laptop'), phone: createDevice('phone') };
  const names = ['laptop', 'phone'] as const;

  const waitUntilQuiet = async (): Promise<void> => {
    for (let quietTurns = 0; quietTurns < QUIET_TURNS; quietTurns += 1) {
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });

      const idle = await server.waitUntilIdle();

      if (idle.hadWork || unfinishedWork > idle.stuckRequests) {
        quietTurns = -1;
      }
    }
  };

  const lateFailures: Array<unknown> = [];

  // what the player asks for can wait on time that has yet to pass, so the world goes on once
  // nothing more can happen at this moment, whether or not the request has finished
  const runUntilQuiet = async (
    action: () => Promise<void> | void,
    onLateFailure: (error: unknown) => void,
  ): Promise<ReadonlyArray<unknown>> => {
    const failures: Array<unknown> = [];
    let isQuiet = false;

    const runCaught = async (): Promise<void> => {
      try {
        await action();
      } catch (error) {
        if (isQuiet) {
          onLateFailure(error);
        } else {
          failures.push(error);
        }
      }
    };

    ignoreRejection(runCaught(), 'the caller gets the failure');

    await waitUntilQuiet();

    isQuiet = true;

    return failures;
  };

  const recordFailure = (error: unknown): void => {
    trace.push(`action failed: ${String(error)}`);
  };

  // a player can ask for something that fails, and the trace says so
  const runAction = async (action: () => Promise<void> | void): Promise<void> => {
    const failures = await runUntilQuiet(action, recordFailure);

    for (const failure of failures) {
      recordFailure(failure);
    }
  };

  // what a test sets up has to happen, or the test would judge a situation that never came about
  const runSetup = async (action: () => Promise<void> | void): Promise<void> => {
    const failures = await runUntilQuiet(action, (error) => {
      lateFailures.push(error);
    });

    const [failure] = [...lateFailures.splice(0), ...failures];

    if (failure !== undefined) {
      throw new Error('the setup failed, for the reason in the cause', { cause: failure });
    }
  };

  const signIn = async (name: DeviceName): Promise<void> => {
    if (devices[name].isSignedIn()) {
      return;
    }

    sessionCount += 1;

    const session: DeviceSession = {
      id: `session${sessionCount}`,
      token: await createToken(`session${sessionCount}`),
    };

    // the player was warned that signing in here gives up what the other devices have yet to send
    for (const other of names.filter((candidate) => candidate !== name)) {
      if (devices[other].isSignedIn()) {
        ledger.recordGivenUp(other);
        displaced.add(other);
      }
    }

    displaced.delete(name);

    currentSessionID = session.id;

    devices[name].setSession(session);

    await runAction(() => devices[name].openTab());
  };

  const displaced = new Set<DeviceName>();

  // a device that has yet to find out it was replaced plays on, and that play was given up too
  const updateGivenUp = (): void => {
    for (const name of displaced) {
      ledger.recordGivenUp(name);
    }
  };

  let guestDevice: DeviceName | null = null;
  let guestUserID: null | string = null;

  // the player's own play stays on the device, unsent, while someone else uses it
  const signInGuest = async (name: DeviceName): Promise<void> => {
    if (guestUserID === null) {
      const guest = await createTestUser(db, { password: null });

      await createAvatarRow(db, { id: GUEST_AVATAR_ID, seed: avatarSeed, userId: guest.user.id });

      guestUserID = guest.user.id;
    }

    const token = await createToken(GUEST_SESSION_ID, guestUserID);

    guestDevice = name;

    devices[name].setSession({ id: GUEST_SESSION_ID, token });
    devices[name].setAvatarID(GUEST_AVATAR_ID);

    await runAction(() => devices[name].openTab());
  };

  let meddlerUserID: null | string = null;

  const resolveMeddler = async () => {
    if (meddlerUserID === null) {
      const other = await createTestUser(db, { password: null });

      await createAvatarRow(db, { id: MEDDLER_AVATAR_ID, userId: other.user.id });

      meddlerUserID = other.user.id;
    }

    const token = await createServiceToken({
      actingSessionID: 'meddler',
      actingUserID: meddlerUserID,
      audience: 'service-activity',
      expiresIn: '2h',
      privateKey: keyPair.privateKey,
    });

    return createMeddler({
      avatarID: MEDDLER_AVATAR_ID,
      sendToServer: (request) => server.sendRequest(request, clock.now(), 'meddler'),
      token,
    });
  };

  const readStoredSteps = async () => {
    const rows = await db
      .selectFrom('activityCheckpoints')
      .innerJoin('activities', 'activities.id', 'activityCheckpoints.activityId')
      .select([
        'activityCheckpoints.activityId',
        'activityCheckpoints.hash',
        'activityCheckpoints.payload',
      ])
      .where('activities.avatarId', 'in', [avatarID, characterIDs.spare, GUEST_AVATAR_ID])
      .execute();

    return rows.map((row) => ({
      key: buildStepKey(row.activityId, row.hash),
      payload: row.payload,
    }));
  };

  return {
    collectUnspent: () => [
      ...lateFailures.map(String),
      ...names.flatMap((name) => devices[name].collectUnspent()),
      ...(server.isStallUnspent() ? ['stall-next-request'] : []),
    ],
    breakStorage: (name) =>
      runSetup(() => {
        devices[name].breakStorage();
      }),
    cheat: (name, trick) =>
      runSetup(() => {
        devices[name].cheat(trick);
      }),
    chooseAutoRetry: (name, isOn) => runAction(() => devices[name].chooseAutoRetry(isOn)),
    chooseCharacter: async (name, character) => {
      if (character === 'spare') {
        await db
          .insertInto('avatars')
          .values(createMockAvatar({ id: characterIDs.spare, seed: avatarSeed, userId: userID }))
          .onConflict((oc) => oc.doNothing())
          .execute();
      }

      const answer = await accountPage.selectCharacter(character);

      if (answer.kind === 'chosen') {
        devices[name].setAvatarID(characterIDs[character]);
      }

      return answer;
    },
    removeCharacter: (character) => runSetup(() => accountPage.removeCharacter(character)),
    resetAccount: () => runSetup(() => runTracked(accountPage.resetAccount)),
    clearStorage: (name) =>
      runAction(() => {
        ledger.recordGivenUp(name);
        devices[name].clearStorage();
      }),
    closeTab: (name) =>
      runAction(() => {
        devices[name].closeTab();
      }),
    breakService: () => runSetup(server.breakService),
    changePastRules: () => runSetup(() => server.changePastRules(clock.now())),
    endOldRules: () => runSetup(() => server.endOldRules(clock.now())),
    replaceSecrets: () => runSetup(() => server.replaceSecrets(clock.now())),
    shipUpdate: (part) => runSetup(() => server.shipUpdate(clock.now(), part)),
    cleanUp: () => runSetup(() => server.cleanUp(clock.now())),
    crashTabAfterSaves: (name, saves) =>
      runSetup(() => {
        devices[name].crashTabAfterSaves(saves);
      }),
    dismissNotices: (name) =>
      runSetup(() => {
        devices[name].dismissNotices();
      }),
    dropConnection: (name) => runAction(() => devices[name].setConnection(false)),
    failNextCheck: (steps) => runSetup(() => server.failNextCheck(steps, clock.now())),
    finishStalled: () => runSetup(server.finishStalled),
    holdNextFight: () => runSetup(() => server.holdNext(clock.now())),
    lookBeyondMap: (name) => devices[name].lookBeyondMap(),
    loseNextReply: (name) =>
      runSetup(() => {
        devices[name].loseNextReply();
      }),
    meddle: async (meddling) => {
      const meddler = await resolveMeddler();

      const fight = await db
        .selectFrom('activities')
        .select('id')
        .where('avatarId', '=', avatarID)
        .orderBy('startedAt', 'desc')
        .executeTakeFirstOrThrow();

      return meddler.meddle(meddling, { avatarID, fightID: fight.id });
    },
    openTab: (name) => runAction(() => devices[name].openTab()),
    passTime: async (durationMs) => {
      const endMs = clock.now() + durationMs;

      while (clock.now() < endMs) {
        const frameMs = Math.min(FRAME_MS, endMs - clock.now());

        clock.advance(frameMs);

        for (const name of names) {
          deviceClocks[name].advance(frameMs);
        }

        await waitUntilQuiet();
      }

      updateGivenUp();
    },
    playAhead: async (name, durationMs) => {
      for (let leftMs = durationMs; leftMs > 0; leftMs -= FRAME_MS) {
        deviceClocks[name].advance(Math.min(FRAME_MS, leftMs));

        await waitUntilQuiet();
      }
    },
    readDevice: (name) => devices[name].readView(),
    readPlay: () => {
      updateGivenUp();

      return ledger.readRecord(readStoredSteps);
    },
    readPlayer: async (character = 'main') => {
      const characterID = characterIDs[character];

      const avatar = await db
        .selectFrom('avatars')
        .select(['level', 'xp'])
        .where('id', '=', characterID)
        .executeTakeFirstOrThrow();

      const activities = await db
        .selectFrom('activities')
        .select(['id', 'status'])
        .where('avatarId', '=', characterID)
        .orderBy('id')
        .execute();

      const items = await db
        .selectFrom('avatarItems')
        .select(['affixes', 'baseId', 'chainIndex', 'ordinal', 'rarityId', 'scopeId'])
        .where('avatarId', '=', characterID)
        .execute();

      const grants = await db
        .selectFrom('avatarGrants')
        .select('key')
        .where('avatarId', '=', characterID)
        .where('kind', '=', 'first_clear')
        .execute();

      return {
        clearedPlaces: grants.map((grant) => grant.key).toSorted(),
        heldFights: activities
          .filter((row) => row.status === 'parked' || row.status === 'quarantined')
          .map((row) => row.id),
        items: items
          .map(
            (item) =>
              `${item.scopeId}/${item.chainIndex}/${item.ordinal} ${item.rarityId} ${item.baseId} ${JSON.stringify(item.affixes)}`,
          )
          .toSorted(),
        level: avatar.level,
        rejectedFights: activities.filter((row) => row.status === 'rejected').map((row) => row.id),
        xp: avatar.xp,
      };
    },
    readTrace: () => trace,
    refuseNextFight: (name) =>
      runSetup(() => {
        devices[name].armRefusal();
      }),
    releaseHeldFights: () => runSetup(() => server.releaseHeld(clock.now())),
    remove: async () => {
      for (const name of names) {
        devices[name].closeTab();
      }

      await waitUntilQuiet();

      server.removeCachedFights();

      await seedRemovedUser({ db }, { userID });

      if (guestUserID !== null) {
        await seedRemovedUser({ db }, { userID: guestUserID });
      }

      if (meddlerUserID !== null) {
        await seedRemovedUser({ db }, { userID: meddlerUserID });
      }
    },
    repeatNextStart: (name) =>
      runSetup(() => {
        devices[name].repeatNextStart();
      }),
    restartServer: () => runSetup(() => server.restart(clock.now())),
    restoreConnection: (name) => runAction(() => devices[name].setConnection(true)),
    restoreService: () => runSetup(server.restoreService),
    rollBack: () => runSetup(() => server.rollBack(clock.now(), avatarID)),
    keepCopy: () => runSetup(() => server.keepCopy(clock.now(), avatarID)),
    settle: () => runSetup(() => server.settle(clock.now())),
    settleOne: async () => {
      let answer: CheckAnswer = 'nothing-to-check';

      await runSetup(async () => {
        answer = await server.settleOne(clock.now());
      });

      return answer;
    },
    judgeByNewestRules: () => runSetup(() => server.judgeByNewestRules(clock.now(), avatarID)),
    readCheckingServer: server.readCheckingServer,
    signIn,
    signInGuest,
    signOut: async (name) => {
      if (!devices[name].isSignedIn()) {
        return;
      }

      await runAction(() => devices[name].removeUndelivered());

      devices[name].setSession(null);

      if (guestDevice === name) {
        guestDevice = null;

        devices[name].setAvatarID(avatarID);

        return;
      }

      ledger.recordGivenUp(name);

      currentSessionID = null;
    },
    spoilUnfinishedChecks: () => runSetup(() => server.spoilCachedFights(clock.now(), avatarID)),
    stallNextCheck: (steps) => runSetup(() => server.stallNextCheck(steps, clock.now())),
    stallNextRequest: (name, steps) =>
      runSetup(() => {
        server.stallNextRequest(`${playerName}/${name}`, steps);
      }),
    startFight: (name, place) => runAction(() => devices[name].startFight(place)),
    startFightOutOfReach: (name) => runSetup(() => devices[name].startFightOutOfReach()),
    stopFight: (name) => runAction(() => devices[name].stopFight()),
    turnAwayNext: (name, reason) =>
      runSetup(() => {
        devices[name].turnAwayNext(reason);
      }),
  };
}
