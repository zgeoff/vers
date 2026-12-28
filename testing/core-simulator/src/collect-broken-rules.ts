import { isDeepStrictEqual } from 'node:util';
import { checkCommittedBatch } from '@vers/ledger-checks';
import type { CommittedBatch } from '@vers/ledger-checks';

interface Fight {
  readonly avatarID: string;
  readonly closeID: string;
}

export interface Observations {
  readonly saves: ReadonlyArray<Fight & { playedMs: number }>;
  readonly closes: ReadonlyArray<
    Fight & {
      xp: number;
      clear?: number | null;
      items: ReadonlyArray<string>;
      reportID: string;
    }
  >;
  readonly settled: ReadonlyArray<Fight>;
  readonly xp: ReadonlyArray<Fight & { amount: number }>;
  readonly clears: ReadonlyArray<Fight & { place: number | null }>;
  readonly mints: ReadonlyArray<Fight & { items: ReadonlyArray<string> }>;
  readonly reports: ReadonlyArray<Fight & { reportID: string }>;
  readonly batches: ReadonlyArray<CommittedBatch>;
  readonly accepted: ReadonlyArray<{ linkID: string; history: string; live: string | null }>;
  readonly notices: ReadonlyArray<{ avatarID: string; fights: number; playedMs: number }>;
  readonly pending: ReadonlyArray<string>;
}

export function collectBrokenRules(record: Observations, when: 'now' | 'at-rest') {
  const twice: Array<string> = [];
  const partial: Array<string> = [];

  const keys = new Map<string, Fight>();

  for (const rows of [
    record.closes,
    record.settled,
    record.xp,
    record.clears,
    record.mints,
    record.reports,
  ]) {
    for (const row of rows) {
      keys.set(JSON.stringify([row.avatarID, row.closeID]), row);
    }
  }

  for (const fight of keys.values()) {
    const matches = (row: Fight) =>
      row.avatarID === fight.avatarID && row.closeID === fight.closeID;

    const id = `${fight.avatarID}/${fight.closeID}`;
    const close = record.closes.find(matches);
    const settled = record.settled.filter(matches);

    if (settled.length > 1) {
      twice.push(`${id} settlement`);
    }

    if (settled.length > 0 && !close) {
      partial.push(`${id} close`);
    }

    const check = (name: string, values: ReadonlyArray<unknown>, expected: unknown) => {
      if (values.length > 1) {
        twice.push(`${id} ${name}`);
      }

      if (
        settled.length > 0
          ? values.length === 0 || values.some((value) => !isDeepStrictEqual(value, expected))
          : values.length > 0
      ) {
        partial.push(`${id} ${name}`);
      }
    };

    check(
      'xp',
      record.xp.filter(matches).map((row) => row.amount),
      close?.xp,
    );

    // The online owner read merges optimistic and settled nodes.
    if (close?.clear !== undefined || record.clears.some(matches)) {
      check(
        'clears',
        record.clears.filter(matches).map((row) => row.place),
        close?.clear,
      );
    }

    check(
      'mints',
      record.mints.filter(matches).map((row) => row.items),
      close?.items,
    );

    check(
      'reports',
      record.reports.filter(matches).map((row) => row.reportID),
      close?.reportID,
    );
  }

  const goods: Array<string> = [];

  for (const [index, batch] of record.batches.entries()) {
    const label = `batch ${index + 1}`;

    for (const failure of checkCommittedBatch(batch)) {
      goods.push(`${label} ${failure}`);
    }
  }

  const lost = new Set<string>();

  if (when === 'at-rest') {
    // Step 8a has no takeover, sign-out or restore. No loss of honest play is permitted.
    for (const save of record.saves) {
      if (
        !record.settled.some(
          (row) => row.avatarID === save.avatarID && row.closeID === save.closeID,
        )
      ) {
        lost.add(`${save.avatarID}/${save.closeID}`);
      }
    }

    for (const notice of record.notices) {
      lost.add(`unexpected notice ${notice.avatarID} ${notice.fights} ${notice.playedMs}`);
    }
  }

  return [
    ...twice.map((detail) => ({ rule: 'fight-paid-twice', detail })),
    ...partial.map((detail) => ({ rule: 'fight-half-paid', detail })),
    ...goods.map((detail) => ({ rule: 'goods-wrong', detail })),
    ...record.accepted
      .filter((row) => row.history !== row.live)
      .map((row) => ({ rule: 'landed-on-ended-history', detail: row.linkID })),
    ...Array.from(lost, (detail) => ({ rule: 'loss-untold', detail })),
    ...(when === 'at-rest' ? record.pending : []).map((detail) => ({ rule: 'stuck', detail })),
  ];
}
