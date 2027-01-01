import { generateTOTP } from '@epic-web/totp';
import { screenCalls } from '@vers/game-contract/screen-calls';
import { z } from 'zod';
import { expect, test } from '../src/test-utils/test';
import { buildAvatarName } from '../src/test-utils/verify/build-avatar-name';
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
    await page.getByRole('link', { name: 'Click to start' }).click();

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
    await expect(page.getByRole('link', { name: 'Click to start' })).toBeVisible();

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
