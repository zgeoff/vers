import { expect, test } from 'bun:test';
import { endSiteSession } from './end-site-session';

function setupTest() {
  const steps: Array<string> = [];

  const end = (saved: string, hasAnswer: boolean) =>
    endSiteSession(
      {
        session: {
          read: () => Promise.resolve({ accountID: saved }),
          write: (accountID) => {
            steps.push(`saved ${accountID}`);

            return Promise.resolve();
          },
        },
        sendSignOut: (accountID) => {
          steps.push(`sent ${accountID}`);

          return Promise.resolve(hasAnswer);
        },
        openHome: () => {
          steps.push('home');
        },
      },
      'ada',
    );

  return { steps, end };
}

test('it takes the account off this device before it asks the site, then leaves the game', async () => {
  const ctx = setupTest();

  const hasEnded = await ctx.end('ada', true);

  expect(hasEnded).toBeTrue();
  expect(ctx.steps).toStrictEqual(['saved null', 'sent ada', 'home']);
});

test('it stays in the game when the site did not answer', async () => {
  const ctx = setupTest();

  const hasEnded = await ctx.end('ada', false);

  expect(hasEnded).toBeFalse();
  expect(ctx.steps).toStrictEqual(['saved null', 'sent ada']);
});

test('it keeps an account that another tab signed in to since', async () => {
  const ctx = setupTest();

  await ctx.end('bea', true);

  expect(ctx.steps).toStrictEqual(['sent ada', 'home']);
});
