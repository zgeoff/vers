import { screenCalls } from '@vers/game-contract/screen-calls';
import { z } from 'zod';
import { expect, test } from '../src/test-utils/test';
import { buildAvatarName } from '../src/test-utils/verify/build-avatar-name';
import { runSignUp } from '../src/test-utils/verify/run-sign-up';
import { startBuiltStack } from '../src/test-utils/verify/start-built-stack';
import { appHeader } from './constants';

// Node serves the built site here, and passes each call on to the five services of the new game, as
// it does on the live site.
test('it signs up, plays a fight on the new game and is paid for it', async ({ page }) => {
  // measured at 31 s on a host with 2 cores and no graphics card
  test.setTimeout(75_000);

  const stack = await startBuiltStack();

  try {
    const runID = Date.now();

    await runSignUp(page, {
      origin: stack.webURL,
      codeSource: 'stack',
      email: `e2e-play-${runID}@vers.test`,
      mockAccountsURL: undefined,
      password: `e2e-password-${runID}`,
      resendStubURL: stack.resendURL,
      username: `e2eplay${runID}`,
    });

    // sign-up ends in the original game, which the stack doesn't run
    await expect(page).not.toHaveURL(/\/onboarding/u);

    await page.goto(`${stack.webURL}/play`);
    await page.getByRole('textbox', { name: 'Name' }).fill(buildAvatarName());
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Click to start' }).click();

    // a new avatar loses about 3 of its first 10 fights, and the game settles a lost one too
    const won = page.getByText(/(?<waves>\d+) of \k<waves> waves cleared/u);
    const lost = page.getByRole('heading', { name: 'Your avatar fell' });

    await expect(won.or(lost)).toBeVisible({ timeout: 30_000 });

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

    // the web server allows 60 calls a minute, and the page's own calls count
    await expect
      .poll(() => sendCall('/api/game/readRewards', { avatarID, cursor: null }), {
        intervals: [2000],
        timeout: 30_000,
      })
      .toMatchObject({ kind: 'page', rewards: [{ entryID: expect.any(String) }] });
  } finally {
    await stack.stop();
  }
});
