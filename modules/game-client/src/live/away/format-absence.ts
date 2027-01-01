import { formatDuration } from './format-duration';
import type { Absence } from './pick-absence';

// what the time away came to, a sentence for each thing that there is to say
export function formatAbsence(absence: Absence): ReadonlyArray<string> {
  const closes = absence.closes;
  const kept = closes.filter((close) => close.state !== 'lost');
  const paid = closes.filter((close) => close.state === 'paid');
  const unsent = closes.filter((close) => close.state === 'unsent');
  const stored = closes.filter((close) => close.state === 'stored');
  const kills = kept.reduce((sum, close) => sum + close.kills, 0);
  const lost = closes.length - kept.length;
  const levels = absence.levels > 0 ? `, ${formatCount(absence.levels, 'level')} gained` : '';

  const lines = [
    `While you were away: ${formatCount(kept.length, 'fight')}, ${formatCount(kills, 'kill')}, ${formatXP(paid)}${levels}.`,
  ];

  if (unsent.length > 0) {
    lines.push(
      `${formatWaiting(unsent.length)} to be sent. ${formatXP(unsent)} and the rewards come after that.`,
    );
  }

  if (stored.length > 0) {
    lines.push(
      `${formatWaiting(stored.length)} to be checked. ${formatXP(stored)} and the rewards come after that.`,
    );
  }

  if (lost > 0) {
    lines.push(`${formatCount(lost, 'fight')} ${lost === 1 ? 'was' : 'were'} lost, with no pay.`);
  }

  if (absence.skippedMs > 0) {
    lines.push(
      `Nothing was played for ${formatDuration(absence.skippedMs)} of it, because this device can play only so long with no connection.`,
    );
  }

  return lines;
}

function formatCount(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function formatXP(closes: Absence['closes']): string {
  const xp = closes.reduce((sum, close) => sum + close.xp, 0);

  return `${xp < 0 ? '' : '+'}${xp} XP`;
}

function formatWaiting(count: number): string {
  return `${formatCount(count, 'fight')} ${count === 1 ? 'waits' : 'wait'}`;
}
