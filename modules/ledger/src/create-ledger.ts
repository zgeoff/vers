import type { Clock } from '@vers/caller';
import { writeYes } from '@vers/ledger-contract';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import { parseBatch } from './decisions/parse-batch';
import type { Context } from './decisions/types';
import { createTransaction } from './storage/create-transaction';
import { queries } from './storage/queries';
import { readCompletion } from './storage/read-completion';
import { readRows } from './storage/read-rows';
import { recordAnswer } from './storage/record-answer';
import { runBatch } from './storage/run-batch';
import type {
  AvatarLedger,
  Completion,
  FeatureLedger,
  FeatureLimits,
  Hold,
  LedgerPorts,
} from './types';

export interface Options {
  readonly limits: FeatureLimits;
  readonly retired: ReadonlyArray<string>;
  readonly clock: Clock;
  readonly statNames: Context['statNames'];
}

export function createLedger(file: SQLiteFile, ports: LedgerPorts, options: Options) {
  const statNames = options.statNames;

  const context: Context = {
    caller: { kind: 'play' },
    statNames,
    nowMs: 0,
    content: [],
    grants: [],
    inUse: [],
    crafts: [],
    accounts: [],
    signatures: [],
  };

  const transaction = (tx: Tx) =>
    createTransaction(tx, ports, { ...context, nowMs: options.clock.now() });

  const avatar = (id: string): AvatarLedger => ({
    readAccount: () => readAsync(() => file.run((tx) => transaction(tx).readAccount(id))),
    listGear: (afterID) => readAsync(() => file.run((tx) => transaction(tx).listGear(id, afterID))),
  });

  const feature = (name: string) => {
    const removed = options.retired.includes(name);

    if (!name || (!removed && !Object.hasOwn(options.limits, name))) {
      throw new RangeError('Unknown ledger feature');
    }

    const caller: Context['caller'] = {
      kind: 'feature',
      name,
      retired: removed,
      limits: removed ? [] : (options.limits[name] ?? []),
    };

    const readHolds = (tx: Tx, ids: Array<string>): Array<Hold> => {
      const rows = readRows(tx, statNames);
      const holds = rows.holds(name, ids, []);
      const avatars = rows.avatars(holds.map((hold) => hold.owner.avatarID));

      return holds.map((hold) => {
        const owner = avatars.find((row) => row.id === hold.owner.avatarID);

        if (!owner) {
          throw new Error('Missing hold owner');
        }

        return {
          owner: hold.owner,
          itemID: hold.itemID,
          holdID: hold.holdID,
          endedAtMs: hold.endedAtMs,
          terms: hold.terms,
          economy: owner.economy,
          lentTo: null,
        };
      });
    };

    return {
      readHold(id) {
        return readAsync(() => file.run((tx) => readHolds(tx, [id])[0] ?? null));
      },
      listHolds(afterID) {
        return readAsync(() =>
          file.run((tx) => {
            let query = queries
              .selectFrom('ledger_holds')
              .select('id')
              .where('feature', '=', name)
              .where('ended_at_ms', 'is', null);

            if (afterID !== null) {
              query = query.where('id', '>', afterID);
            }

            const ids = tx.all(query.orderBy('id').limit(500)).map((row) => row.id);
            const holds = readHolds(tx, ids);

            return ids.flatMap((id) => holds.find((row) => row.holdID === id) ?? []);
          }),
        );
      },
      readItems(ids) {
        if (removed) {
          return Promise.reject(new Error('Retired ledger feature'));
        }

        return readAsync(() =>
          file.run((tx) =>
            readRows(tx, statNames)
              .items(ids.slice(0, 500))
              .map((row) => row.item),
          ),
        );
      },
      async submit(input: unknown) {
        const batch = parseBatch({ ...context, caller }, input);
        const accounts: Array<Context['accounts'][number]> = [];
        const signatures: Array<Context['signatures'][number]> = [];

        const keys = new Map<number, Uint8Array>();

        if (
          batch &&
          file.read(
            queries
              .selectFrom('ledger_batches')
              .select('key')
              .where('feature', '=', name)
              .where('key', '=', batch.key),
          ).length === 0
        ) {
          for (const yes of batch.consents) {
            const accountID = ports.findAccountID(yes.by);

            if (accountID === null) {
              continue;
            }

            accounts.push({ avatarID: yes.by, accountID });

            const text = writeYes({
              accountID,
              by: yes.by,
              feature: name,
              key: batch.key,
              moves: batch.moves,
              untilMs: yes.untilMs,
            });

            const signed = await ports.isSigned({ ...yes }, text);

            if (signed) {
              signatures.push({ text, signature: yes.signature });
            }
          }

          for (const [index, move] of batch.moves.entries()) {
            if (move.kind === 'craft') {
              const answer = await readAsync(() => ports.readCraftKey(move.by, move.itemID)).catch(
                () => null,
              );

              if (answer?.kind === 'key') {
                keys.set(index, answer.key);
              }
            }
          }
        }

        const checked = batch
          ? { key: batch.key, moves: batch.moves, consents: batch.consents }
          : null;

        const result = file.run((tx) =>
          runBatch(
            tx,
            ports,
            { ...context, caller, nowMs: options.clock.now(), accounts, signatures },
            { input: checked, keys },
          ),
        );

        recordAnswer(name, result.answer, result.before, result.after);

        return result.answer;
      },
    } satisfies FeatureLedger;
  };

  return {
    transaction,
    feature,
    avatar,
    readCompletion: (name: string, id: string, key: string): Promise<Completion> => {
      if (!name || !key || !id || !Object.hasOwn(options.limits, name)) {
        return Promise.resolve({ kind: 'unknown' });
      }

      return readAsync(() => file.run((tx) => readCompletion(tx, name, id, key))).catch(
        (): Completion => ({ kind: 'unknown' }),
      );
    },
  };
}

function readAsync<T>(read: () => T | Promise<T>): Promise<T> {
  return new Promise<T>((resolve) => {
    resolve(read());
  });
}
