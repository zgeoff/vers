import { expect, test } from 'bun:test';
import type { ShownStatus } from '@vers/device-contract';
import { collectPlayNews } from './collect-play-news';

test.each<{ title: string; status: Partial<ShownStatus>; lines: ReadonlyArray<string> }>([
  { title: 'nothing while play goes on with a connection', status: {}, lines: [] },
  {
    title: 'nothing of a near end while deliveries still arrive',
    status: { playsUntilMs: 1_200_000 },
    lines: [],
  },
  {
    title: 'that there is no connection, with hours left',
    status: { isOffline: true },
    lines: [
      'No connection to the game. Fights are saved on this device, and sent once it is back.',
    ],
  },
  {
    title: 'how long is left in the last hour, in whole minutes',
    status: { isOffline: true, playsUntilMs: 2_759_999 },
    lines: ['No connection to the game. Reconnect within 45 min to keep progressing.'],
  },
  {
    title: 'that the time is up when the last fight is on',
    status: { isOffline: true, playsUntilMs: 0 },
    lines: ['No connection to the game. Reconnect now to keep progressing.'],
  },
  {
    title: 'to sign in when the session is what ended',
    status: { mustSignIn: true, playsUntilMs: 3_600_000 },
    lines: ['Sign in within 1 h to keep progressing.'],
  },
  {
    title: 'to update when the game is too old',
    status: { mustUpdate: true, playsUntilMs: 1_800_000 },
    lines: ['Update within 30 min to keep progressing.'],
  },
  {
    title: 'how far a catch-up has come, and that there is no connection',
    status: {
      isOffline: true,
      doing: { kind: 'catching-up', fromMs: 0, atMs: 3_600_000, toMs: 10_800_000 },
    },
    lines: [
      'Catching up… 2 fights so far, 1 level gained. 2 h left to play.',
      'No connection to the game. Fights are saved on this device, and sent once it is back.',
    ],
  },
  {
    title: 'how long is left during a catch-up',
    status: {
      isOffline: true,
      playsUntilMs: 1_800_000,
      doing: { kind: 'catching-up', fromMs: 0, atMs: 3_600_000, toMs: 10_800_000 },
    },
    lines: [
      'Catching up… 2 fights so far, 1 level gained. 2 h left to play.',
      'No connection to the game. Reconnect within 30 min to keep progressing.',
    ],
  },
  {
    title: 'that the time has run out',
    status: { isOffline: true, doing: { kind: 'stopped', reason: 'no-time-left' } },
    lines: ['No connection to the game. Progress is paused — reconnect to continue.'],
  },
  {
    title: 'that the game still has fights to take after the connection is back',
    status: { doing: { kind: 'stopped', reason: 'no-time-left' } },
    lines: ['Progress is paused until the game has taken the fights that wait to be sent.'],
  },
  {
    title: 'to sign in once the time has run out without a session',
    status: { mustSignIn: true, doing: { kind: 'stopped', reason: 'no-time-left' } },
    lines: ['Progress is paused — sign in to continue.'],
  },
  {
    title: 'to update once the time has run out in an old game',
    status: { mustUpdate: true, doing: { kind: 'stopped', reason: 'no-time-left' } },
    lines: ['Progress is paused — update to continue.'],
  },
  {
    title: 'that the device could not save, and that there is no connection',
    status: { isOffline: true, doing: { kind: 'stopped', reason: 'cannot-save' } },
    lines: [
      'No connection to the game. This device could not save, so play has stopped. Free up storage on this device, then open the game again.',
    ],
  },
  {
    title: 'that a fight is broken',
    status: { doing: { kind: 'stopped', reason: 'step-differs' } },
    lines: [
      'This fight can’t go on because of a fault in the game. Start another one from the map.',
    ],
  },
  {
    title: 'what to do after a stop with no words of its own',
    status: { doing: { kind: 'stopped', reason: 'build-differs' } },
    lines: ['Play has stopped. Start a fight from the map to go on.'],
  },
  {
    title: 'that another tab plays',
    status: { doing: { kind: 'other-tab-plays' } },
    lines: ['The game plays in another tab.'],
  },
])('it says $title', (row) => {
  const lines = collectPlayNews({
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: 86_400_000,
      doing: { kind: 'playing' },
      ...row.status,
    },
    nowMs: 0,
    fights: 2,
    levels: 1,
  });

  expect(lines).toStrictEqual(row.lines);
});
