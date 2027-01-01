import { generateTOTP } from '@epic-web/totp';
import { screenCalls } from '@vers/game-contract/screen-calls';
import { z } from 'zod';
import { expect, test } from '../src/test-utils/test';
import { buildAvatarName } from '../src/test-utils/verify/build-avatar-name';
import { readWorkerCalls } from '../src/test-utils/verify/read-worker-calls';
import { runSignUp } from '../src/test-utils/verify/run-sign-up';
import { startBuiltStack } from '../src/test-utils/verify/start-built-stack';
import { appHeader } from './constants';

// Node serves the built site here, and passes each call on to the five services of the new game, as
// it does on the live site.
test('it signs up, plays a fight on the new game and is paid for it', async ({
  codeSource,
  page,
}) => {
  // measured at 53 s on a host with 2 cores and no graphics card
  test.setTimeout(106_000);

  const stack = await startBuiltStack(codeSource);

  try {
    // the page has to say so before any script runs
    await page.route('**/play/assets/*.js', (route) => route.abort());
    await page.goto(`${stack.webURL}/play`);

    await expect(page.getByText('Loading your game…')).toBeVisible();

    await page.unroute('**/play/assets/*.js');

    // and keep saying so while it asks the site who is signed in
    const asked = Promise.withResolvers<void>();
    const held = Promise.withResolvers<void>();

    await page.route('**/api/accounts/readToken**', async (route) => {
      asked.resolve();

      await held.promise;

      await route.continue();
    });

    await page.reload();

    await asked.promise;

    await expect(page.getByText('Loading your game…')).toBeVisible();

    held.resolve();

    await expect(page.getByText('Sign in to play')).toBeVisible();

    const runID = Date.now();

    await runSignUp(page, {
      origin: stack.webURL,
      codeSource: 'stack',
      email: `e2e-play-${runID}@vers.test`,
      mockAccountsURL: undefined,
      password: `e2e-password-${runID}`,
      returnPath: '/play',
      resendStubURL: stack.resendURL,
      username: `e2eplay${runID}`,
    });

    await expect(page).toHaveURL(`${stack.webURL}/play/avatars/create`);

    await page.getByRole('textbox', { name: 'Name' }).fill(buildAvatarName());
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Clear the waves' }).click();

    // the next fight starts a second after a win, and the panel stays up through it
    const won = page.getByRole('region', { name: 'Last fight' });
    const lost = page.getByRole('heading', { name: 'Your avatar fell' });

    await expect(won.or(lost)).toBeVisible({ timeout: 60_000 });

    const signedIn = await page.request.post(`${stack.webURL}/api/accounts/readToken?use=play`, {
      headers: { origin: stack.webURL },
    });

    const signedInBody: unknown = await signedIn.json();

    const session = z.object({ token: z.string() }).parse(signedInBody);

    const sendCall = async (path: string, input: unknown): Promise<unknown> => {
      const answer = await page.request.post(`${stack.webURL}${path}`, {
        headers: { ...appHeader, authorization: `Bearer ${session.token}` },
        data: { json: input },
      });

      const body: unknown = await answer.json();

      return z.object({ json: z.unknown() }).parse(body).json;
    };

    const featureAnswer = await sendCall('/api/features/callFeature', {
      feature: 'none',
      name: 'none',
      avatarID: 'none',
      input: null,
    });

    expect(featureAnswer).toStrictEqual({ kind: 'no-such-call' });

    const listed = await sendCall('/api/game/listAvatars', undefined);

    const avatarID = screenCalls.listAvatars.output.parse(listed)[0]?.avatarID;

    await expect
      .poll(() => sendCall('/api/game/readRewards', { avatarID, cursor: null }), {
        intervals: [2000],
        timeout: 30_000,
      })
      .toStrictEqual({
        kind: 'page',
        nextCursor: null,

        // the run repeats, so a second fight can be paid before this asks again
        rewards: expect.arrayContaining([
          {
            counts: expect.any(Array),
            entryID: expect.any(String),
            items: expect.any(Array),
            xp: expect.any(Number),
          },
        ]),
      });
  } finally {
    await stack.stop();
  }
});

test('it refuses no call of two accounts that play from one address', async ({
  browser,
  codeSource,
}) => {
  // measured at 39 s and 49 s on a host with 2 cores and no graphics card
  test.setTimeout(100_000);

  const stack = await startBuiltStack(codeSource);
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);

  try {
    const runID = Date.now();

    await Promise.all(
      contexts.map(async (context, index) => {
        const page = await context.newPage();

        await runSignUp(page, {
          origin: stack.webURL,
          codeSource: 'stack',
          email: `e2e-home-${index}-${runID}@vers.test`,
          mockAccountsURL: undefined,
          password: `e2e-password-${runID}`,
          returnPath: '/play',
          resendStubURL: stack.resendURL,
          username: `e2ehome${index}${runID}`,
        });

        await page.waitForURL(`${stack.webURL}/play/avatars/create`);
        await page.getByRole('textbox', { name: 'Name' }).fill(buildAvatarName());
        await page.getByRole('button', { name: 'Create Avatar' }).click();
        await page.getByRole('link', { name: 'Clear the waves' }).click();

        const won = page.getByText(/(?<waves>\d+) of \k<waves> waves cleared/u);
        const lost = page.getByRole('heading', { name: 'Your avatar fell' });

        await won.or(lost).waitFor({ timeout: 60_000 });
      }),
    );

    // each account's device plays in a worker of its own
    await expect
      .poll(async () => {
        const workers = await readWorkerCalls(browser);

        return workers.filter((calls) => calls.some((call) => call.path === '/api/game/deliver'))
          .length;
      })
      .toBe(2);

    const workers = await readWorkerCalls(browser);

    expect(workers.flat().filter((call) => call.status !== 200)).toStrictEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await stack.stop();
  }
});

test('it turns on two-factor from the game, and a log-out on the account page ends the game too', async ({
  codeSource,
  page,
}) => {
  // measured at 27 s on a host with 2 cores and no graphics card
  test.setTimeout(75_000);

  const stack = await startBuiltStack(codeSource);

  try {
    const runID = Date.now();

    await runSignUp(page, {
      origin: stack.webURL,
      codeSource: 'stack',
      email: `e2e-account-${runID}@vers.test`,
      mockAccountsURL: undefined,
      password: `e2e-password-${runID}`,
      returnPath: '/play',
      resendStubURL: stack.resendURL,
      username: `e2eacct${runID}`,
    });

    await expect(page).toHaveURL(`${stack.webURL}/play/avatars/create`);

    await page.getByRole('textbox', { name: 'Name' }).fill(buildAvatarName());
    await page.getByRole('button', { name: 'Create Avatar' }).click();

    // the page opens the map once the avatar is saved, which would close a screen opened before it
    await expect(page.getByRole('link', { name: 'Clear the waves' })).toBeVisible();

    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Game' }).click();

    // the game has to be saved before it can open with no server
    await expect(page.getByText('Ready offline.')).toBeVisible({ timeout: 20_000 });

    await page.getByRole('tab', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Open your account' }).click();
    await page.getByRole('link', { name: 'Enable 2FA' }).click();

    const authenticatorText = await page.getByText(/^otpauth:/u).textContent();

    const authenticator = new URL(authenticatorText ?? '').searchParams;

    const code = await generateTOTP({
      algorithm: 'SHA-256',
      digits: Number(authenticator.get('digits')),
      period: Number(authenticator.get('period')),
      secret: authenticator.get('secret') ?? '',
    });

    await page.locator('html[data-hydrated]').waitFor();
    await page.getByTestId('otp-input').pressSequentially(code.otp);
    await page.getByRole('button', { name: 'Enable 2FA' }).click();

    await expect(page).toHaveURL(`${stack.webURL}/account`);
    await expect(page.getByText('Two-factor authentication is enabled.')).toBeVisible();

    await page.getByRole('link', { name: 'Back to the game' }).click();
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Open your account' }).click();
    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('button', { name: 'Log out' }).click();

    await expect(page).toHaveURL(`${stack.webURL}/`);

    await stack.stop();
    await page.goto(`${stack.webURL}/play`);

    await expect(page.getByText('Sign in to play')).toBeVisible();
  } finally {
    await stack.stop();
  }
});
