import type { ShownStatus } from '@vers/device-contract';
import { formatDuration } from '../away/format-duration';
import { formatStop } from './format-stop';

interface PlayNewsInput {
  readonly status: ShownStatus;
  readonly nowMs: number;

  // what the time away has given so far
  readonly fights: number;
  readonly levels: number;
}

const NO_CONNECTION = 'No connection to the game.';

// What the player has to know of their play on any screen: why it stopped, how far a catch-up has
// come, how long it can go on, and that there is no connection.
export function collectPlayNews(input: PlayNewsInput): ReadonlyArray<string> {
  const status = input.status;
  const doing = status.doing;

  if (doing.kind === 'stopped') {
    const stop = formatStop(doing.reason, status);

    return [status.isOffline ? `${NO_CONNECTION} ${stop}` : stop];
  }

  if (doing.kind === 'other-tab-plays') {
    return ['The game plays in another tab.'];
  }

  if (doing.kind === 'catching-up') {
    const fights = formatCount(input.fights, 'fight');
    const levels = input.levels > 0 ? `, ${formatCount(input.levels, 'level')} gained` : '';
    const left = formatDuration(doing.toMs - doing.atMs);

    return [
      `Catching up… ${fights} so far${levels}. ${left} left to play.`,
      ...collectCutOff(status, input.nowMs),
    ];
  }

  return collectCutOff(status, input.nowMs);
}

function formatCount(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

const MINUTE_MS = 60_000;
const WARNING_MS = 3_600_000;

// that nothing is sent, and how long play can go on that way once less than an hour is left
function collectCutOff(status: ShownStatus, nowMs: number): ReadonlyArray<string> {
  const isCutOff = status.isOffline || status.mustSignIn || status.mustUpdate;
  const leftMs = (status.playsUntilMs ?? Number.POSITIVE_INFINITY) - nowMs;

  if (!isCutOff || leftMs > WARNING_MS) {
    return status.isOffline
      ? [`${NO_CONNECTION} Fights are saved on this device, and sent once it is back.`]
      : [];
  }

  // a deadline is never said to be later than it is
  const minutes = Math.floor(leftMs / MINUTE_MS);
  const when = minutes < 1 ? 'now' : `within ${formatDuration(minutes * MINUTE_MS)}`;
  const warning = `${pickRemedy(status)} ${when} to keep progressing.`;

  return [status.isOffline ? `${NO_CONNECTION} ${warning}` : warning];
}

function pickRemedy(status: ShownStatus): string {
  if (status.mustSignIn) {
    return 'Sign in';
  }

  return status.mustUpdate ? 'Update' : 'Reconnect';
}
