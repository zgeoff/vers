import { expect, test } from 'bun:test';
import { openSignIn } from './open-sign-in';
import type { SiteAccount } from './types';

function setupTest() {
  const events: Array<string> = [];

  const press = async (site: SiteAccount) => {
    const hasOpened = await openSignIn({
      readAccount: () => Promise.resolve(site),
      reload: () => {
        events.push('reload');
      },
      openLogin: () => {
        events.push('login');
      },
    });

    return { hasOpened, events };
  };

  return { press };
}

test.each([
  {
    title: 'opens the login page when nobody is signed in to the site',
    site: { kind: 'signed-out' },
    result: { hasOpened: true, events: ['login'] },
  },
  {
    title: 'starts the game again when another tab has signed the site in',
    site: { kind: 'signed-in', accountID: 'alice' },
    result: { hasOpened: true, events: ['reload'] },
  },
  {
    title: 'stays in the game when the site gives no answer',
    site: { kind: 'no-answer' },
    result: { hasOpened: false, events: [] },
  },
] satisfies ReadonlyArray<{
  title: string;
  site: SiteAccount;
  result: { hasOpened: boolean; events: ReadonlyArray<string> };
}>)('it $title', async (row) => {
  const ctx = setupTest();

  const result = await ctx.press(row.site);

  expect(result).toStrictEqual(row.result);
});
