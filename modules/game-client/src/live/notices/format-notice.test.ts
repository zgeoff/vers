import { expect, test } from 'bun:test';
import { formatNotice } from './format-notice';

test.each([
  { reason: 'taken-over', title: 'Playing on another device', text: /another device/u },
  { reason: 'signed-out', title: 'You signed out', text: /ended with the sign-out/u },
  { reason: 'missing-link', title: 'Some play was lost', text: /no longer has/u },
  { reason: 'avatar-deleted', title: 'Avatar deleted', text: /was deleted/u },
  { reason: 'restored', title: 'The game went back in time', text: /trades and sales/u },
  { reason: 'game-changed', title: 'The game changed', text: /every avatar starts again/u },
  { reason: 'a-new-reason', title: 'Some play has ended', text: /The game ended the play/u },
])('it words the reason $reason', (input) => {
  const told = formatNotice(
    { id: 'notice', accountID: 'ada', avatarID: 'sage', reason: input.reason, lost: null },
    'Sage',
  );

  expect(told).toStrictEqual({
    title: input.title,
    text: expect.stringMatching(input.text),
    loss: null,
  });
});

test('it says how much play was lost', () => {
  const told = formatNotice(
    {
      id: 'notice',
      accountID: 'ada',
      avatarID: 'sage',
      reason: 'taken-over',
      lost: { fights: 2, playedMs: 300_000 },
    },
    'Sage',
  );

  expect(told.loss).toBe('Lost, because it was never sent: 2 fights (5 min of play).');
});
