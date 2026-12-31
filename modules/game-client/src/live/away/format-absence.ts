import { formatDuration } from './format-duration';
import type { Absence } from './pick-absence';

// what the time away came to, a sentence for each thing that there is to say
export function formatAbsence(absence: Absence): ReadonlyArray<string> {
  const closes = absence.closes;
  const kills = closes.reduce((sum, close) => sum + close.kills, 0);
  const paid = closes.filter((close) => close.state !== 'lost');
  const xp = paid.reduce((sum, close) => sum + close.xp, 0);
  const fights = formatCount(closes.length, 'fight');
  const total = `${xp < 0 ? '' : '+'}${xp}`;
  const lines = [`While you were away: ${fights}, ${formatCount(kills, 'kill')}, ${total} XP.`];
  const unsent = closes.filter((close) => close.state === 'unsent').length;
  const stored = closes.filter((close) => close.state === 'stored').length;
  const lost = closes.length - paid.length;

  if (unsent > 0) {
    lines.push(`${formatWaiting(unsent)} to be sent. The XP and rewards come after that.`);
  }

  if (stored > 0) {
    lines.push(`${formatWaiting(stored)} to be checked. The XP and rewards come after that.`);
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

function formatWaiting(count: number): string {
  return `${formatCount(count, 'fight')} ${count === 1 ? 'waits' : 'wait'}`;
}
