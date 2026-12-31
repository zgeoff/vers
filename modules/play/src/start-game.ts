import { openLink, unbuilt } from '@vers/caller';
import { createQueries } from '@vers/sqlite';
import type { NotAPromise, Tx } from '@vers/sqlite';
import { statNames } from '@vers/stats/names';
import { createAvatar, listAvatars, readDeliveryAvatar } from './create-avatar';
import { createOwners } from './create-owners';
import { deliver } from './deliver';
import { readRecords } from './delivery/read-records';
import { recordDelivery } from './delivery/record-delivery';
import { revealNodes } from './delivery/reveal-nodes';
import { createSignInNumber, openAvatar, readWriter } from './open-avatar';
import { createSettlement } from './payment/create-settlement';
import { startPaymentMetrics } from './payment/record-payment';
import { startSettler } from './payment/start-settler';
import { readGoods, readRewards } from './read-rewards';
import { createPlayReports } from './reports/create-play-reports';
import { leaveDevice } from './sign-in/leave-device';
import { takeDevice } from './sign-in/take-device';
import type { PlayTables } from './tables/play.generated';
import type { AddVersion, GameParts, HostedPlayerCalls, Player, RunningGame } from './types';
import { createVersionAdmission } from './versions/create-version-admission';
import { createVersionStore } from './versions/create-version-store';

export async function startGame(parts: GameParts): Promise<RunningGame> {
  const schedule =
    parts.clock.schedule ??
    ((fire: () => void, delay: number) => {
      const timer = setTimeout(fire, delay);

      return () => {
        clearTimeout(timer);
      };
    });

  let currentContent: Parameters<AddVersion>[0]['content'] = null;

  const storage = await import('@vers/ledger');

  const ledger = storage.createLedger(
    parts.file,
    {
      isSigned: parts.signer.isSigned,
      readCraftKey: parts.keys.readCraftKey,
      createGrantID: () => parts.random(16).toHex(),
      readInUse: () => [],
      readCounted: (name) => currentContent?.counted.find((row) => row.name === name) ?? null,
      makeCrafted: () => ({ kind: 'does-not-fit' }),
    },
    {
      limits: parts.limits,
      retired: [],
      clock: parts.clock,
      statNames,
    },
  );

  const queries = createQueries<PlayTables>();
  const file = parts.file;
  const reports = createPlayReports(file);

  const owners = createOwners(
    { file, clock: parts.clock, transaction: ledger.transaction },
    () => null,
    () => {},
  );

  const readSignInNumber = (player: Player) =>
    file.run((tx) => readWriter(tx, player)?.sign_in_number ?? 0);

  let admission: ReturnType<typeof createVersionAdmission> | undefined;
  let store: ReturnType<typeof createVersionStore> | undefined;
  let settler: ReturnType<typeof startSettler> | undefined;

  const tasks = new Map<Promise<unknown>, Promise<void>>();

  const runBackground = (label: string, work: () => Promise<void>) => {
    const task = work();

    const observe = async () => {
      try {
        await task;
      } catch (error) {
        console.error(label, error);
      } finally {
        tasks.delete(task);
      }
    };

    tasks.set(task, observe());
  };

  const startPayment = (image: ReturnType<typeof createVersionStore>) => {
    const settlement = createSettlement({
      file,
      clock: parts.clock,
      ledger,
      reports,
      readRules: image.readRules,
      readStageKey: parts.keys.readStageKey,
      play: parts.replay.play,
      run: (id, work) => owners.run(id, (owner) => work(owner.tx)),
    });

    return startSettler({
      ...settlement,
      fightsAtOnce: parts.replay.fightsAtOnce,
      schedule: (delay, resume) => schedule(resume, delay),
      runBackground,
      reportFault(_id, error) {
        console.error('Settlement failed', error);
      },
    });
  };

  const startIfReady = () => {
    if (store && !settler && (admission?.readVersions().length ?? 0) > 0) {
      settler = startPayment(store);
    }
  };

  const addVersion: AddVersion = async (input) => {
    const rulesFile = input.rulesFile;
    const content = input.content;

    if (!rulesFile || !content || input.checkedAgainst !== null) {
      return { kind: 'not-checked' };
    }

    if (!admission) {
      store = createVersionStore(file, rulesFile, content);
      currentContent = content;

      admission = createVersionAdmission({
        ...store,
        rulesFile,
        content,
        replay: parts.replay,
        schedule(delay, retry) {
          const check = async () => {
            await retry();

            startIfReady();
          };

          return schedule(() => {
            runBackground('Version retry failed', check);
          }, delay);
        },
      });
    }

    const answer = await admission.run();

    startIfReady();

    return answer;
  };

  const readNews = () => {
    const versions = admission?.readVersions() ?? [];

    return { versions, marks: [], askAgainMs: versions.length === 0 ? 1000 : null };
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
    readSignInNumber,
    createSignInNumber: (player, observed = readSignInNumber(player)) =>
      Promise.resolve(
        file.run((tx) => createSignInNumber(tx, player, observed, parts.clock.now())),
      ),
    takeDevice(player, input, observed = readSignInNumber(player)) {
      const now = parts.clock.now;
      const ports = { observed, now, random: parts.random, dayLimitMs: parts.dayLimitMs };

      return runAccount(player, (tx) => takeDevice(tx, player, input, ports));
    },
    leaveDevice: (player, input, observed = readSignInNumber(player)) =>
      runAccount(player, (tx) =>
        leaveDevice(tx, player, input, { observed, now: parts.clock.now }),
      ),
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
            dayLimitMs: parts.dayLimitMs,
            now: parts.clock.now,
            readNews,
            admit: (entry) =>
              admission
                ? admission.checkDelivery(entry.version)
                : { kind: 'wait', reason: 'version-not-known-yet', retryAfterMs: 1000 },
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
          readNews,
          readVersion(number) {
            const version = admission?.readVersions().find((row) => row.number === number);

            if (!version) {
              throw new Error('Missing version');
            }

            return version;
          },
        }),
      ),
    readContent: (_player, input) => {
      const rules = store?.readRules(1);

      if (!rules || rules.content.contentVersion !== input.contentVersion) {
        return Promise.reject(new Error('NOT_FOUND'));
      }

      return Promise.resolve(rules.content);
    },
    readRulesFile: (_player, input) => {
      const rules = store?.readRules(1);

      if (!rules || rules.rulesFile.hash !== input.fileHash) {
        return Promise.reject(new Error('NOT_FOUND'));
      }

      return Promise.resolve({ source: rules.rulesFile.source });
    },
    renameAvatar: unbuilt,
    deleteAvatar: unbuilt,
  };

  const running = await openLink(
    parts.link,
    {
      players,
      services: {
        openLedger: ledger.feature,
        openAvatarLedger: ledger.avatar,
        readCompletion: ledger.readCompletion,
        readAccountID: (avatarID) => {
          const query = queries
            .selectFrom('play_avatars')
            .select('account_id')
            .where('id', '=', avatarID)
            .where('deleted_at_ms', 'is', null);

          const [owner] = parts.file.run((tx) => tx.all(query));

          if (!owner) {
            return Promise.resolve({ kind: 'not-found' });
          }

          return Promise.resolve({ kind: 'found', accountID: owner.account_id });
        },
        readReports: async (after, limit) => {
          const page = await reports.readReports(after, limit);

          reports.prune(parts.clock.now());

          return page;
        },
      },
      tools: {
        holds: { list: unbuilt, retry: unbuilt },
        content: { readLive: unbuilt, readContent: unbuilt, publishContent: unbuilt },
        addVersion,
      },
    },
    parts.file,
  );

  const stopMetrics = startPaymentMetrics(file, parts.clock);

  return {
    ...running,
    stop: async () => {
      stopMetrics();
      admission?.stop();
      settler?.stop();

      await Promise.allSettled(tasks.values());

      owners.stop();

      await running.stop();
    },
    addVersion,
  };
}
