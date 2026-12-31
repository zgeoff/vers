import { stringifyCanonical } from '@vers/canonical-json';
import type { createLedger } from '@vers/ledger';
import { parseRecordKey } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { checkReportFigures } from '../reports/check-report-figures';
import type { createPlayReports } from '../reports/create-play-reports';
import { play } from '../storage/play';
import type { GameParts, LootKeys, Replay } from '../types';
import type { createVersionStore } from '../versions/create-version-store';
import { readPendingEntry } from './read-pending-entry';
import { runPass } from './run-pass';
import type { Payment, Settlement } from './types';

interface Parts
  extends Pick<GameParts, 'file' | 'clock'>, Pick<LootKeys, 'readStageKey'>, Pick<Replay, 'play'> {
  readonly ledger: Pick<ReturnType<typeof createLedger>, 'transaction'>;
  readonly reports: Pick<ReturnType<typeof createPlayReports>, 'append'>;
  readonly readRules: ReturnType<typeof createVersionStore>['readRules'];
  readonly run: (avatarID: string, work: (tx: Tx) => Settlement) => Promise<Settlement>;
}

export function createSettlement(parts: Parts) {
  const file = parts.file;

  const readPending = () =>
    file
      .read(
        play
          .selectFrom('play_entries')
          .innerJoin('play_avatars', 'play_avatars.id', 'play_entries.avatar_id')
          .select('avatar_id')
          .distinct()
          .where('settled_at_ms', 'is', null)
          .where('void_at_ms', 'is', null)
          .where('held_at_ms', 'is', null)
          .where('deleted_at_ms', 'is', null)
          .orderBy('avatar_id'),
      )
      .map((row) => row.avatar_id);

  const readNext = (id: string) => file.run((tx) => readPendingEntry(tx, id, parts.readRules));

  const run = (id: string, work: (payment: Payment) => Settlement) =>
    parts.run(id, (tx) => {
      const ledger = parts.ledger.transaction(tx);

      const [avatar] = tx.all(
        play
          .selectFrom('play_avatars')
          .selectAll()
          .where('id', '=', id)
          .where('deleted_at_ms', 'is', null)
          .where('held_at_ms', 'is', null),
      );

      const [next] = tx.all(
        play
          .selectFrom('play_entries')
          .selectAll()
          .where('avatar_id', '=', id)
          .where('settled_at_ms', 'is', null)
          .where('void_at_ms', 'is', null)
          .orderBy('position')
          .limit(1),
      );

      if (!avatar || !next) {
        return 'moved';
      }

      const now = parts.clock.now();
      const update = play.updateTable('play_avatars').where('id', '=', id);

      return work({
        isNext: (entryID, settledID) =>
          entryID === next.id && settledID === avatar.settled_entry_id,
        hold(fault) {
          tx.all(
            update.set({
              held_at_ms: now,
              hold_json: JSON.stringify({ entryID: next.id, ...fault }),
            }),
          );
        },
        settle(state, paidXP) {
          const endedID = avatar.settled_open_entry_id;
          let bytes = next.bytes;

          // a choice during a stage leaves the steps for the close that they prove
          if (endedID !== null && endedID !== state.openEntryID) {
            for (const step of tx.all(
              play.selectFrom('play_steps').select('bytes').where('open_entry_id', '=', endedID),
            )) {
              bytes += step.bytes;
            }

            tx.all(play.deleteFrom('play_steps').where('open_entry_id', '=', endedID));
          }

          tx.all(
            play
              .updateTable('play_writers')
              .set((expression) => ({ unpaid_bytes: expression('unpaid_bytes', '-', bytes) }))
              .where('account_id', '=', avatar.account_id),
          );

          tx.all(
            play
              .updateTable('play_entries')
              .set({ settled_at_ms: now, paid_xp: paidXP, stated_json: null })
              .where('id', '=', next.id),
          );

          tx.all(
            update.set({
              settled_entry_id: next.id,
              settled_open_entry_id: state.openEntryID,
              settled_core_json: stringifyCanonical(state.core),
              xp: state.xp,
              level: state.level,
            }),
          );

          tx.all(play.deleteFrom('play_records').where('avatar_id', '=', id));

          for (const record of state.records) {
            if (record.value === null) {
              continue;
            }

            const key = parseRecordKey(record.key);

            invariant(key, 'Invalid record key');

            tx.all(
              play.insertInto('play_records').values({
                avatar_id: id,
                kind: key.kind,
                id: key.id,
                value_json: stringifyCanonical(record.value),
              }),
            );
          }
        },
        readAccount: ledger.readAccount,
        submit: ledger.submit,
        checkReportFigures(figures) {
          const fault = checkReportFigures(figures);

          return fault ? { path: 'figures', proved: fault, sent: null } : null;
        },
        addReport(input) {
          parts.reports.append(
            tx,
            {
              entry: input.entry,
              figures: input.figures,
              worn: input.worn,
              account: { economy: input.economy },
              core: { xp: input.xp },
              landedAtMs: next.landed_at_ms,
            },
            now,
          );
        },
      });
    });

  return {
    readPending,
    runPass: (id: string) =>
      runPass(id, { readNext, run, readStageKey: parts.readStageKey, play: parts.play }),
  };
}
