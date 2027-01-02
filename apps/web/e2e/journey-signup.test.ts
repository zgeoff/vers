import { expect, test } from '../src/test-utils/test';
import { buildAvatarName } from '../src/test-utils/verify/build-avatar-name';
import { runSignUp } from '../src/test-utils/verify/run-sign-up';
import { startBuiltStack } from '../src/test-utils/verify/start-built-stack';
import { waitForHoneypotWindow } from '../src/test-utils/verify/wait-for-honeypot-window';

test('it leads a sign-up, a log-in and the front page into the game', async ({
  codeSource,
  page,
}) => {
  // measured at 25 s on a host with 2 cores and no graphics card
  test.setTimeout(75_000);

  const stack = await startBuiltStack(codeSource);

  try {
    const runID = Date.now();
    const email = `e2e-signup-${runID}@vers.test`;
    const password = `e2e-password-${runID}`;
    const avatarName = buildAvatarName();
    const avatarLink = page.getByRole('link', { name: `Switch avatar (${avatarName})` });

    await runSignUp(page, {
      origin: stack.webURL,
      codeSource: 'stack',
      email,
      mockAccountsURL: undefined,
      password,
      resendStubURL: stack.resendURL,
      username: `e2esignup${runID}`,
    });

    await expect(page).toHaveURL(`${stack.webURL}/play/avatars/create`);

    await page.getByRole('textbox', { name: 'Name' }).fill(avatarName);
    await page.getByRole('button', { name: 'Create Avatar' }).click();

    // the page opens the map once the avatar is saved, which would close a screen opened before it
    await expect(page.getByRole('link', { name: 'Clear the waves' })).toBeVisible();

    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Log out' }).click();

    await expect(page).toHaveURL(`${stack.webURL}/`);

    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('link', { name: 'Log in' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);

    await waitForHoneypotWindow(page);

    await page.getByRole('button', { exact: true, name: 'Login' }).click();

    await expect(page).toHaveURL(/\/play(?:\/|$)/u);
    await expect(avatarLink).toBeVisible();

    await page.goto(stack.webURL);
    await page.getByRole('link', { name: 'Enter game' }).click();

    await expect(page).toHaveURL(/\/play(?:\/|$)/u);
    await expect(avatarLink).toBeVisible();
  } finally {
    await stack.stop();
  }
});
