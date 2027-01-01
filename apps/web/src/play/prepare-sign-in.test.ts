import { expect, test } from 'bun:test';
import { prepareSignIn } from './prepare-sign-in';
import type { SiteAccount } from './types';

function setupTest() {
  const events: Array<string> = [];
  const later: Array<() => Promise<void>> = [];
  let session: { readonly accountID: string } | null = null;
  let changesTo: string | null = null;

  // another tab saves an account while this one waits for the site's answer
  const changeWhileWaiting = (accountID: string) => {
    changesTo = accountID;
  };

  // opens a page that finds the saved account, the site's account and the device's own word
  const openPage = async (saved: string | null, site: SiteAccount, mustSignIn = false) => {
    session = saved === null ? null : { accountID: saved };

    await prepareSignIn({
      session: {
        read: () => Promise.resolve(session),
        write: (accountID) => {
          events.push(`write ${accountID}`);

          return Promise.resolve();
        },
      },
      device: {
        signIn: () => {
          events.push('sign in');

          return Promise.resolve({ kind: 'signed-in' });
        },
        watch: async function* watch(input) {
          events.push(`watch ${JSON.stringify(input.avatarID)}`);

          yield {
            kind: 'status',
            status: {
              mustSignIn,
              mustUpdate: false,
              isOffline: false,
              playsUntilMs: null,
              doing: { kind: 'idle' },
            },
          };

          await Promise.withResolvers<void>().promise;
        },
      },
      readAccount: (limitMs) => {
        events.push(`wait ${limitMs}`);

        if (changesTo !== null) {
          session = { accountID: changesTo };
        }

        return Promise.resolve(site);
      },
      runLater: (task) => {
        later.push(task);
      },
    });

    events.push('show');

    for (const task of later) {
      await task();
    }

    return events;
  };

  return { openPage, changeWhileWaiting };
}

test('it saves a new account before the game shows, and signs the device in after', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage(null, { kind: 'signed-in', accountID: 'alice' });

  expect(events).toStrictEqual(['wait 15000', 'write alice', 'show', 'sign in']);
});

test('it changes to the account that the site has now', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('bob', { kind: 'signed-in', accountID: 'alice' });

  expect(events).toStrictEqual(['wait 3000', 'write alice', 'show', 'sign in']);
});

// 11
test('it opens as the account that is saved here when no answer comes', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', { kind: 'no-answer' });

  expect(events).toStrictEqual(['wait 3000', 'show']);
});

test('it leaves a device alone that plays the same account', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', { kind: 'signed-in', accountID: 'alice' });

  expect(events).toStrictEqual(['wait 3000', 'show', 'watch null']);
});

// 74
test('it signs the device in again after a session that ended during play', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', { kind: 'signed-in', accountID: 'alice' }, true);

  expect(events).toStrictEqual(['wait 3000', 'show', 'watch null', 'sign in']);
});

test('it asks for a sign-in when the site says that nobody is signed in', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', { kind: 'signed-out' });

  expect(events).toStrictEqual(['wait 3000', 'write null', 'show']);
});

// 63
test('it leaves the account that another tab saved during the wait', async () => {
  const ctx = setupTest();

  ctx.changeWhileWaiting('bob');

  const events = await ctx.openPage(null, { kind: 'signed-in', accountID: 'alice' });

  expect(events).toStrictEqual(['wait 15000', 'show']);
});
