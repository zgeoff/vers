import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { expect, test } from '../src/test-utils/test';
import { buildAvatarName } from '../src/test-utils/verify/build-avatar-name';
import { runSignUp } from '../src/test-utils/verify/run-sign-up';
import { startBuiltStack } from '../src/test-utils/verify/start-built-stack';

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

    // a new avatar loses about 3 of its first 10 fights, and the game pays for a lost one too
    const won = page.getByText(/(?<waves>\d+) of \k<waves> waves cleared/u);
    const lost = page.getByRole('heading', { name: 'Your avatar fell' });

    await expect(won.or(lost)).toBeVisible({ timeout: 30_000 });

    const signedIn = await page.request.post(`${stack.webURL}/api/accounts/readToken?use=play`, {
      headers: { origin: stack.webURL },
    });

    const signedInBody: unknown = await signedIn.json();
    const session = z.object({ token: z.string() }).parse(signedInBody);

    const answer = await page.request.post(`${stack.webURL}/api/features/callFeature`, {
      headers: { authorization: `Bearer ${session.token}` },
      data: { json: { feature: 'none', name: 'none', avatarID: 'none', input: null } },
    });

    const answered: unknown = await answer.json();

    expect(answered).toStrictEqual({ json: { kind: 'no-such-call' } });

    // the game reports a fight once it has paid for it, and the features service asks for each report
    const features = new DatabaseSync(stack.featuresFile, { readOnly: true });
    const lastReport = features.prepare('SELECT max(number) AS number FROM feature_numbers');

    try {
      await expect.poll(() => lastReport.get()?.['number'], { timeout: 30_000 }).toBeGreaterThan(0);
    } finally {
      features.close();
    }
  } finally {
    await stack.stop();
  }
});
