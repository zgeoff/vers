import { expect, test } from '../src/test-utils/test';
import { buildAvatarName } from '../src/test-utils/verify/build-avatar-name';
import { runSignUpIntoGame } from '../src/test-utils/verify/run-sign-up-into-game';
import { waitForHoneypotWindow } from '../src/test-utils/verify/wait-for-honeypot-window';

test('it signs up, creates an avatar, and can navigate the shell to settings and log out', async ({
  codeSource,
  mockAccountsURL,
  page,
  resendStubURL,
}) => {
  const runID = Date.now();

  await runSignUpIntoGame(page, {
    avatarName: buildAvatarName(),
    codeSource,
    email: `e2e-signup-${runID}@vers.test`,
    mockAccountsURL,
    password: `e2e-password-${runID}`,
    resendStubURL,
    username: `e2esignup${runID}`,
  });

  await expect(page.locator('canvas').first()).toBeVisible();

  // a click fired while the main thread is blocked is silently dropped — the game shell's
  // hydration always costs a variable stretch, and the canvas's scene setup adds more in suites
  // that run with the renderer flag on — so retry until the nav visibly opens
  await expect(async () => {
    await page.getByRole('link', { exact: true, name: 'Settings' }).click();

    await expect(page).toHaveURL(/\/settings$/u, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });

  await page.getByRole('link', { name: 'Open your account' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
});

test('it logs a fresh account out and back in, landing signed in at respite', async ({
  codeSource,
  mockAccountsURL,
  page,
  resendStubURL,
}) => {
  const runID = Date.now();
  const email = `e2e-login-${runID}@vers.test`;
  const password = `e2e-password-${runID}`;

  await runSignUpIntoGame(page, {
    avatarName: buildAvatarName(),
    codeSource,
    email,
    mockAccountsURL,
    password,
    resendStubURL,
    username: `e2elogin${runID}`,
  });

  await expect(async () => {
    await page.getByRole('link', { exact: true, name: 'Settings' }).click();

    await expect(page).toHaveURL(/\/settings$/u, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });

  await page.getByRole('link', { name: 'Open your account' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page).toHaveURL('/');

  await page.goto('/login');
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { exact: true, name: 'Login' }).click();

  await expect(page).toHaveURL(/\/respite$/u);
});
