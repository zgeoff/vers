import { expect, test } from 'bun:test';
import { openSignIn } from './open-sign-in';
import type { SiteAccount } from './types';

function setupTest() {
  const events: Array<string> = [];

  const press = async (site: SiteAccount) => {
    await openSignIn({
      readAccount: () => Promise.resolve(site),
      reload: () => {
        events.push('reload');
      },
      openLogin: () => {
        events.push('login');
      },
    });

    return events;
  };

  return { press };
}

test.each([{ kind: 'signed-out' }, { kind: 'no-answer' }] as const)(
  'it opens the login page when the site answers $kind',
  async (site) => {
    const ctx = setupTest();

    const events = await ctx.press(site);

    expect(events).toStrictEqual(['login']);
  },
);

test('it starts the game again when another tab has signed the site in', async () => {
  const ctx = setupTest();

  const events = await ctx.press({ kind: 'signed-in', accountID: 'alice' });

  expect(events).toStrictEqual(['reload']);
});
