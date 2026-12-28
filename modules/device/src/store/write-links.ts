import type { Json } from '@vers/canonical-json';
import { resolveSave } from '../resolve-save';
import type { Answer, LinksWrite, Row } from '../types';
import { writeRecords } from './write-records';

export function writeLinks(row: Row, write: LinksWrite, clockSeenMs: number): Answer {
  const avatar = row.avatar;
  const summary = avatar.summary;
  const closes = [...summary.closes];
  let core = avatar.play.core;
  let atMs = write.play.playedUntilMs;

  const times = new Map<string, number>();

  for (const link of write.links.toReversed()) {
    if (link.kind === 'entry') {
      times.set(link.entry.id, atMs);

      atMs -= link.entry.playedMs;
    }
  }

  const [first] = write.links;
  const fresh = first?.kind === 'entry' && first.entry.role === 'opens' && atMs === write.nowMs;

  const save = resolveSave(
    {
      prepared: atMs,
      current: fresh ? write.nowMs : avatar.play.playedUntilMs,
      nowMs: write.nowMs,
      clockSeenMs,
    },
    avatar.play.plan,
    write.play.plan,
  );

  if (save.kind === 'moved') {
    return 'moved';
  }

  let last = avatar.play.lastLinkID;

  for (const link of write.links) {
    const id = link.kind === 'entry' ? link.entry.id : link.step.id;

    if (row.positions.has(id)) {
      return 'moved';
    }

    row.tip++;
    last = id;

    if (link.kind === 'entry') {
      const entry = link.entry;

      if (
        entry.avatarID !== avatar.identity.avatarID ||
        entry.historyID !== avatar.identity.historyID
      ) {
        return 'moved';
      }

      row.totalMs += entry.playedMs;

      if (entry.role === 'opens' || entry.role === 'closes') {
        row.steps = [];
      }

      if (entry.role === 'closes') {
        const endMs = times.get(id) ?? Infinity;
        const absence = row.cutoffs.find((group) => endMs <= group.cutoffMs) ?? summary.absence;
        const away = absence !== null && (absence.cutoffMs === null || endMs <= absence.cutoffMs);

        closes.push({
          entryID: id,
          historyID: entry.historyID,
          position: row.tip,
          absenceID: away ? absence.id : null,
          seen: !away,
          state: 'unsent',
          xp: pickXP(entry.stated.core) - pickXP(core),
          kills: countKills(entry.stated.pay),
        });
      }

      core = entry.stated.core;
    } else {
      row.steps.push(link.step);
    }

    row.positions.set(id, { position: row.tip, playedMs: row.totalMs });
    row.links.push({ link, position: row.tip, atMs: write.nowMs });
  }

  if (last !== write.play.lastLinkID || write.links.length === 0) {
    return 'moved';
  }

  row.cutoffs = row.cutoffs.filter((group) => group.cutoffMs > write.play.playedUntilMs);
  avatar.play = { ...write.play, plan: save.plan };
  avatar.summary = { ...summary, closes };

  writeRecords(row, write.puts);

  return 'saved';
}

function pickXP(core: Json) {
  return core !== null && typeof core === 'object' && 'xp' in core && typeof core['xp'] === 'number'
    ? core['xp']
    : 0;
}

function countKills(pay: Json) {
  let kills = 0;

  if (
    pay !== null &&
    typeof pay === 'object' &&
    'figures' in pay &&
    Array.isArray(pay['figures'])
  ) {
    const figures: ReadonlyArray<Json> = pay['figures'];

    for (const figure of figures) {
      if (
        figure !== null &&
        typeof figure === 'object' &&
        'name' in figure &&
        figure['name'] === 'fight/kills' &&
        'amount' in figure &&
        typeof figure['amount'] === 'number'
      ) {
        kills += figure['amount'];
      }
    }
  }

  return kills;
}
