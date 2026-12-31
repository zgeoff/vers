import type { DeviceOutputs } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { formatDuration } from '../away/format-duration';

export type Notice = Extract<DeviceOutputs['readNotices'], ReadonlyArray<unknown>>[number];

interface NoticeText {
  readonly title: string;
  readonly text: string;

  // null when nothing was lost
  readonly loss: string | null;
}

// What happened to the play on this device, in words.
export function formatNotice(notice: Notice, name: string): NoticeText {
  const told = match(notice.reason)
    .with('taken-over', () => ({
      title: 'Playing on another device',
      text: `You signed in on another device, and ${name} went on from there.`,
    }))
    .with('signed-out', () => ({
      title: 'You signed out',
      text: `The play of ${name} on this device ended with the sign-out.`,
    }))
    .with('missing-link', () => ({
      title: 'Some play was lost',
      text: `The game is missing a part of ${name}’s play that this device no longer has, so ${name} goes on from the last fight that the game holds.`,
    }))
    .with('avatar-deleted', () => ({
      title: 'Avatar deleted',
      text: 'An avatar that played on this device was deleted.',
    }))
    .with('restored', () => ({
      title: 'The game went back in time',
      text: 'The game was restored from a backup, so your newest trades and sales were undone.',
    }))
    .otherwise(() => ({
      title: 'Some play has ended',
      text: `The game ended the play of ${name} on this device.`,
    }));

  return { ...told, loss: notice.lost ? formatLoss(notice.lost) : null };
}

// as "2 fights (5 min of play)"
export function formatLostPlay(lost: NonNullable<Notice['lost']>): string {
  return `${lost.fights} ${lost.fights === 1 ? 'fight' : 'fights'} (${formatDuration(lost.playedMs)} of play)`;
}

function formatLoss(lost: NonNullable<Notice['lost']>): string {
  return `Lost, because it was never sent: ${formatLostPlay(lost)}.`;
}
