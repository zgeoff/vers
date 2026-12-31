import { expect, test } from 'bun:test';
import { prepareSignIn } from './prepare-sign-in';

function setupTest() {
  const events: Array<string> = [];
  const later: Array<() => Promise<void>> = [];

  // opens a page that finds the saved account, the site's account and the device's own word
  const openPage = async (saved: string | null, site: string | null, mustSignIn: boolean) => {
    const session = saved === null ? null : { accountID: saved };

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
        watch: async function* watch() {
          yield { kind: 'status', status: { mustSignIn, doing: { kind: 'idle' } } };

          await Promise.withResolvers<void>().promise;
        },
      },
      readAccount: (limitMs) => {
        events.push(`wait ${limitMs}`);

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

  return { openPage };
}

test('it saves a new account before the game shows, and signs the device in after', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage(null, 'alice', false);

  expect(events).toStrictEqual(['wait 15000', 'write alice', 'show', 'sign in']);
});

test('it changes to the account that the site has now', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('bob', 'alice', false);

  expect(events).toStrictEqual(['wait 3000', 'write alice', 'show', 'sign in']);
});

// 11
test('it opens as the account that played here last when no answer comes', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', null, false);

  expect(events).toStrictEqual(['wait 3000', 'show']);
});

test('it leaves a device alone that plays the same account', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', 'alice', false);

  expect(events).toStrictEqual(['wait 3000', 'show']);
});

// 74
test('it signs the device in again after a session that ended during play', async () => {
  const ctx = setupTest();

  const events = await ctx.openPage('alice', 'alice', true);

  expect(events).toStrictEqual(['wait 3000', 'show', 'sign in']);
});
