import type { Json } from '@vers/canonical-json';
import { resolveSave } from '../resolve-save';
import type { AvatarRow, Draft, LinksWrite, PlayRow, SavedSummary } from '../types';
import { updateRightUses } from './update-right-uses';
import { writeRecords } from './write-records';

interface LinksOptions {
  readonly isSaved: (linkID: string) => boolean;
  readonly clockSeenMs: number;
}

export function writeLinks(
  draft: Draft,
  row: AvatarRow,
  write: LinksWrite,
  options: LinksOptions,
): AvatarRow | null {
  const avatar = row.avatar;
  const avatarID = avatar.identity.avatarID;
  const summary = avatar.summary;
  const closes = [...summary.closes];
  const skippedMs = write.skippedMs ?? 0;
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
      current: fresh ? write.nowMs : avatar.play.playedUntilMs + skippedMs,
      nowMs: write.nowMs,
      clockSeenMs: options.clockSeenMs,
    },
    avatar.play.plan,
    write.play.plan,
  );

  if (save.kind === 'moved') {
    return null;
  }

  let last = avatar.play.lastLinkID;
  let position = row.tip.position;
  let playedMs = row.tip.playedMs;
  let isStepsCleared = false;
  let steps: Array<PlayRow & { table: 'step' }> = [];
  let stepCount = row.steps;
  let lastStepMs = row.lastStepMs;

  const written = new Set<string>();

  for (const link of write.links) {
    const id = link.kind === 'entry' ? link.entry.id : link.step.id;

    if (options.isSaved(id) || written.has(id)) {
      return null;
    }

    written.add(id);

    position++;
    last = id;

    if (link.kind === 'entry') {
      const entry = link.entry;

      if (entry.avatarID !== avatarID || entry.historyID !== avatar.identity.historyID) {
        return null;
      }

      playedMs += entry.playedMs;

      if (entry.role === 'opens' || entry.role === 'closes') {
        isStepsCleared = true;
        steps = [];
        stepCount = 0;
        lastStepMs = 0;
      }

      if (entry.role === 'closes') {
        const endMs = times.get(id) ?? Infinity;
        const absence = row.cutoffs.find((group) => endMs <= group.cutoffMs) ?? summary.absence;
        const away = absence !== null && (absence.cutoffMs === null || endMs <= absence.cutoffMs);

        closes.push({
          entryID: id,
          historyID: entry.historyID,
          position,
          absenceID: away ? absence.id : null,
          seen: !away,
          state: 'unsent',
          xp: pickXP(entry.stated.core) - pickXP(core),
          kills: countKills(entry.stated.pay),
        });
      }

      core = entry.stated.core;
    } else {
      steps.push({ table: 'step', id: [avatarID, stepCount], value: link.step });

      stepCount++;
      lastStepMs = link.step.atMs;
    }

    draft.puts.push(
      { table: 'place', id: [avatarID, id], value: { position, playedMs } },
      {
        table: 'link',
        id: [avatarID, position],
        value: { link, savedAtMs: write.nowMs + row.shiftMs },
      },
    );
  }

  const rights = write.rights ? updateRightUses(row.rights, write.rights, position) : row.rights;

  if (last !== write.play.lastLinkID || write.links.length === 0 || !rights) {
    return null;
  }

  if (isStepsCleared) {
    draft.removes.push({ table: 'step', under: [avatarID] });
  }

  draft.puts.push(...steps);

  writeRecords(draft, avatarID, write.puts);

  return {
    ...row,
    cutoffs: row.cutoffs.filter((group) => group.cutoffMs > write.play.playedUntilMs),
    avatar: {
      ...avatar,
      play: { ...write.play, plan: save.plan },
      summary: {
        ...summary,
        absence: addSkipped(summary.absence, atMs - skippedMs, atMs),
        closes,
      },
    },
    tip: { position, playedMs },
    steps: stepCount,
    lastStepMs,
    rights,
  };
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

// only the part of the skip that falls in the absence, because the player watched the rest
function addSkipped(absence: SavedSummary['absence'], fromMs: number, untilMs: number) {
  if (absence === null) {
    return null;
  }

  const startMs = Math.max(fromMs, absence.fromMs);
  const endMs = Math.min(untilMs, absence.cutoffMs ?? untilMs);

  return { ...absence, skippedMs: absence.skippedMs + Math.max(0, endMs - startMs) };
}
