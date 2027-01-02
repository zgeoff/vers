import { getLogger } from '@logtape/logtape';
import { openLink } from '@vers/caller';
import type { AvatarID } from '@vers/ledger-contract';
import { PLAY_FORMAT } from '@vers/rules/contract';
import type { NotAPromise, Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { createAvatar, listAvatars, readDeliveryAvatar } from './create-avatar';
import { createOwners } from './create-owners';
import { deleteAvatar } from './delete-avatar';
import { deliver } from './deliver';
import { readRecords } from './delivery/read-records';
import { recordDelivery } from './delivery/record-delivery';
import { revealNodes } from './delivery/reveal-nodes';
import { readSettledFights } from './fights/read-settled-fights';
import { prepareGear } from './gear/prepare-gear';
import { returnGear } from './gear/return-gear';
import { createHolds } from './holds/create-holds';
import { describeHold } from './holds/describe-hold';
import { readHolds } from './holds/read-holds';
import { readAvatarID } from './names/read-avatar-id';
import { readNames } from './names/read-names';
import { createSignInNumber, openAvatar, readWriter } from './open-avatar';
import { createSettlement } from './payment/create-settlement';
import { startPaymentMetrics } from './payment/record-payment';
import { reportStops } from './payment/report-stops';
import { startSettler } from './payment/start-settler';
import { readGoods, readRewards } from './read-rewards';
import { renameAvatar } from './rename-avatar';
import { createPlayReports } from './reports/create-play-reports';
import { leaveDevice } from './sign-in/leave-device';
import { requireRecentCheck } from './sign-in/require-recent-check';
import { takeDevice } from './sign-in/take-device';
import { createGameLedger } from './storage/create-game-ledger';
import { resetAccount } from './test-accounts/reset-account';
import type {
  AddVersion,
  GameParts,
  HostedPlayerCalls,
  Player,
  RunningGame,
  SessionCheck,
} from './types';
import { checkVersion } from './versions/check-version';
import { collectMarks } from './versions/collect-marks';
import { createContentStore } from './versions/create-content-store';
import { createVersionAdmission } from './versions/create-version-admission';
import { createVersionStore } from './versions/create-version-store';
import { readTipVersion } from './versions/read-tip-version';
import type { NewsAvatar } from './versions/types';

export async function startGame(parts: GameParts): Promise<RunningGame> {
  const schedule =
    parts.clock.schedule ??
    ((fire: () => void, delay: number) => {
      const timer = setTimeout(fire, delay);

      return () => {
        clearTimeout(timer);
      };
    });

  const store = createVersionStore(parts.file, PLAY_FORMAT);
  const file = parts.file;

  const opened = await createGameLedger(parts, store);

  const ledger = opened.ledger;
  const findAccountID = opened.findAccountID;
  const reports = createPlayReports(file);

  const owners = createOwners(
    { file, clock: parts.clock, transaction: ledger.transaction },
    () => null,
    () => {},
  );

  const openSessionCheck = (player: Player): SessionCheck => ({
    signInNumber: file.run((tx) => readWriter(tx, player)?.sign_in_number ?? 0),
    askedAtMs: parts.clock.now(),
  });

  let settler: ReturnType<typeof startSettler> | undefined;

  const tasks = new Map<Promise<unknown>, Promise<void>>();

  const reportError = (label: string, error: unknown) => {
    getLogger(['vers', 'game']).error(label, { error });

    parts.reportError(error);
  };

  const replay = reportStops(parts.replay, (fault: unknown) => {
    reportError('Replay stopped', fault);
  });

  // every hold with no ID, and none when a sign-out ended the hold first
  const reportHolds = (avatarID: AvatarID | null) => {
    for (const hold of readHolds(file.read, avatarID)) {
      reportError('Avatar held', new Error(describeHold(hold)));
    }
  };

  const runBackground = (label: string, work: () => Promise<void>) => {
    const task = work();

    const observe = async () => {
      try {
        await task;
      } catch (error) {
        reportError(label, error);
      } finally {
        tasks.delete(task);
      }
    };

    tasks.set(task, observe());
  };

  const startPayment = () => {
    const settlement = createSettlement({
      file,
      clock: parts.clock,
      ledger,
      reports,
      readRules: store.readRules,
      readStageKey: parts.keys.readStageKey,
      play: replay.play,
      run: (id, work) => owners.run(id, (owner) => work(owner.tx)),
    });

    // the game may have stopped between a hold and its report
    reportHolds(null);

    return startSettler({
      now: parts.clock.now,
      readPending: settlement.readPending,
      runPass: async (id) => {
        const pass = await settlement.runPass(id);

        if (pass === 'held') {
          reportHolds(id);
        }

        return pass;
      },
      fightsAtOnce: parts.replay.fightsAtOnce,
      schedule: (delay, resume) => schedule(resume, delay),
      runBackground,
      reportFault(id, error) {
        reportError(`Settling avatar ${id} failed`, error);
      },
    });
  };

  // play waits for a proof by its own version, so nothing settles before the game holds one
  const startIfReady = () => {
    if (!settler && store.readLive()) {
      settler = startPayment();
    }
  };

  const admission = createVersionAdmission({
    store,
    now: parts.clock.now,
    replay,
    schedule(delay, retry) {
      const check = async () => {
        const answer = await retry();

        // the caller of the first try heard only that the version waits
        if (answer.kind === 'chain-differs') {
          const chain = answer.chain;

          reportError('Version refused', new Error(`A new rules version differs on ${chain}`));
        }

        startIfReady();
      };

      return schedule(() => {
        runBackground('Version retry failed', check);
      }, delay);
    },
  });

  const addVersion: AddVersion = async (input) => {
    const answer = await admission.run(input);

    startIfReady();

    return answer;
  };

  const contentStore = createContentStore(store, addVersion);

  const readNews = (tx: Tx, avatar: NewsAvatar) => {
    const versions = store.readVersions(avatar, readTipVersion(tx, avatar), parts.clock.now());

    const contents = versions.map((version) => {
      const content = store.readContent(version.contentVersion);

      invariant(content, 'Missing content');

      return content;
    });

    const account = ledger.transaction(tx).readAccount(avatar.id);

    return {
      versions,
      marks: collectMarks(contents, account.counts),
      askAgainMs: versions.length === 0 ? 1000 : null,
    };
  };

  const runAccount = <Answer>(player: Player, work: (tx: Tx) => NotAPromise<Answer>) => {
    const ids = file.run((tx) => listAvatars(tx, player)).map((avatar) => avatar.avatarID);

    return ids.length === 0
      ? Promise.resolve(file.run<Answer>(work))
      : owners.runAll<Answer>(ids, ([owner]) => {
          if (!owner) {
            throw new Error('Missing owner');
          }

          return work(owner.tx);
        });
  };

  const players: HostedPlayerCalls = {
    openSessionCheck,
    createSignInNumber: (player, check = openSessionCheck(player)) =>
      Promise.resolve(
        file.run((tx) => {
          const nowMs = parts.clock.now();

          requireRecentCheck(check, nowMs);

          return createSignInNumber(tx, player, check.signInNumber, nowMs);
        }),
      ),
    takeDevice(player, input, check = openSessionCheck(player)) {
      const now = parts.clock.now;

      const ports = {
        observed: check.signInNumber,
        isQA: check.isQA ?? false,
        now,
        random: parts.random,
        dayLimitMs: parts.dayLimitMs,
      };

      return runAccount(player, (tx) => {
        requireRecentCheck(check, now());

        return takeDevice(tx, player, input, ports);
      });
    },
    leaveDevice(player, input, check = openSessionCheck(player)) {
      const now = parts.clock.now;

      return runAccount(player, (tx) => {
        requireRecentCheck(check, now());

        return leaveDevice(tx, player, input, { observed: check.signInNumber, now });
      });
    },
    createAvatar: (player, input) =>
      Promise.resolve(
        file.run((tx) =>
          createAvatar(tx, player, input, {
            now: parts.clock.now,
            random: parts.random,
            addAvatar: ledger.transaction(tx).addAvatar,
          }),
        ),
      ),
    listAvatars: (player) => Promise.resolve(file.run((tx) => listAvatars(tx, player))),
    readRecords: (player, input) =>
      owners.run(input.avatarID, (owner) => readRecords(owner.tx, player, input)),
    readGoods: (player, input) =>
      owners.run(input.avatarID, (owner) => readGoods(owner.tx, player, input, owner.ledger)),
    readNames: (_player, input) =>
      Promise.resolve(
        file.run((tx) =>
          readNames(tx, input, {
            readOwnedItems: ledger.transaction(tx).readOwnedItems,
            readItemContent: () => store.readNewestContent()?.items ?? null,
          }),
        ),
      ),
    prepareGear: (player, input) =>
      owners.run(input.avatarID, (owner) => prepareGear(owner.tx, player, input, owner.ledger)),
    returnGear: (player, input) =>
      owners.run(input.avatarID, (owner) => returnGear(owner.tx, player, input, parts.clock.now())),
    readRewards: (player, input) =>
      owners.run(input.avatarID, (owner) =>
        readRewards(owner.tx, player, input, owner.ledger.readBatch),
      ),
    revealNodes: (player, input) =>
      revealNodes(player, input, {
        read: file.run,
        readNodeKey: parts.keys.readNodeKey,
        run: (id, work) => owners.run(id, (owner) => work(owner.tx)),
      }),
    async deliver(player, input) {
      const avatarID = input.avatarID;

      const land = async (nodeKeys: ReadonlyMap<string, Uint8Array>) => {
        const result = await owners.run(avatarID, (owner) => {
          const tx = owner.tx;
          const before = readDeliveryAvatar(tx, player, avatarID).tip_entry_id;
          let missing: string | undefined;

          const reply = deliver(tx, player, input, {
            needKey: (id) => {
              missing = id;
            },
            nodeKeys,
            ledger: owner.ledger,
            dayLimitMs: parts.dayLimitMs,
            now: parts.clock.now,
            readNews: (avatar) => readNews(tx, avatar),
            admit: (entry, avatar) =>
              checkVersion(tx, avatar, entry, {
                store,
                nowMs: parts.clock.now(),
                retryAfterMs: admission.readRetryMs(),
              }),
          });

          return {
            reply,
            missing,
            changed: before !== readDeliveryAvatar(tx, player, avatarID).tip_entry_id,
          };
        });

        if (result.changed) {
          settler?.wake(avatarID);
        }

        return result;
      };

      let landed = await land(new Map());

      if (landed.missing !== undefined) {
        const key = await parts.keys.readNodeKey(avatarID, landed.missing);

        if (key.kind === 'key') {
          landed = await land(new Map([[landed.missing, key.key]]));
        }
      }

      recordDelivery(landed.reply.outcome);

      return landed.reply;
    },
    openAvatar: (player, input) =>
      owners.run(input.avatarID, (owner) =>
        openAvatar(owner.tx, player, input, {
          dayLimitMs: parts.dayLimitMs,
          now: parts.clock.now,
          random: parts.random,
          readNews: (avatar) => readNews(owner.tx, avatar),
          readVersion(number, hold) {
            const version = store.readVersion(number, hold, parts.clock.now());

            invariant(version, 'Missing version');

            return version;
          },
        }),
      ),
    readContent: (_player, input) => {
      const content = store.readContent(input.contentVersion);

      return content ? Promise.resolve(content) : Promise.reject(new Error('NOT_FOUND'));
    },
    readRulesFile: (_player, input) => {
      const rulesFile = store.readRulesFile(input.fileHash);

      return rulesFile
        ? Promise.resolve({ source: rulesFile.source })
        : Promise.reject(new Error('NOT_FOUND'));
    },
    renameAvatar: (player, input) =>
      owners.run(input.avatarID, (owner) => renameAvatar(owner.tx, player, input)),
    deleteAvatar(player, input, check = openSessionCheck(player)) {
      const now = parts.clock.now;

      return owners.run(input.avatarID, (owner) => {
        requireRecentCheck(check, now());

        const endAvatar = owner.ledger.endAvatar;

        return deleteAvatar(owner.tx, player, input, {
          observed: check.signInNumber,
          now,
          endAvatar,
        });
      });
    },
  };

  const running = await openLink(
    parts.link,
    {
      players,
      services: {
        openLedger: ledger.feature,
        openAvatarLedger: ledger.avatar,
        readCompletion: ledger.readCompletion,
        readItemContent: async () => {
          const live = await contentStore.readContent(null);

          invariant(live.kind === 'found', 'The live version has content');

          return live.content.items;
        },
        readAccountID: (avatarID) => {
          const accountID = findAccountID(avatarID);

          if (accountID === null) {
            return Promise.resolve({ kind: 'not-found' });
          }

          return Promise.resolve({ kind: 'found', accountID });
        },
        readAvatarID: (name) => Promise.resolve(readAvatarID(file.read, name)),
        readReports: async (after, limit) => {
          const page = await reports.readReports(after, limit);

          reports.prune(parts.clock.now());

          return page;
        },
      },
      tools: {
        fights: {
          list: (input) => Promise.resolve(readSettledFights(file.read, input.afterID)),
        },
        holds: createHolds({ file, clock: parts.clock, wake: (id) => settler?.wake(id) }),
        content: contentStore,
        readRulesFile: (hash) => {
          const rulesFile = store.readRulesFile(hash);

          return rulesFile
            ? Promise.resolve({ kind: 'found', source: rulesFile.source })
            : Promise.resolve({ kind: 'not-found' });
        },
        readReleasedContent: () => {
          const content = store.readReleased();

          return content
            ? Promise.resolve({ kind: 'found', content })
            : Promise.resolve({ kind: 'not-found' });
        },
        addVersion,
        testAccounts: {
          createAvatar: (input) => {
            const { accountID, ...avatar } = input;

            return players.createAvatar({ accountID, sessionID: null }, avatar);
          },
          reset: (input) =>
            runAccount({ accountID: input.accountID, sessionID: null }, (tx) => {
              const owned = ledger.transaction(tx);

              return resetAccount(tx, input, {
                now: parts.clock.now,
                random: parts.random,
                addAvatar: owned.addAvatar,
                endAvatar: owned.endAvatar,
              });
            }),
        },
      },
    },
    parts.file,
  );

  startIfReady();

  const stopMetrics = startPaymentMetrics(file, parts.clock);

  return {
    ...running,
    stop: async () => {
      stopMetrics();

      admission.stop();
      settler?.stop();

      await Promise.allSettled(tasks.values());

      owners.stop();

      await running.stop();
    },
    content: contentStore,
    addVersion,
    addFirstVersion: (image) => {
      const first = store.readFirst(image);

      return first ? addVersion(first) : Promise.resolve(null);
    },
  };
}
