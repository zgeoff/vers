import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { E2EOptions } from '../test';
import { waitForHoneypotWindow } from './wait-for-honeypot-window';
import { waitForVerificationCode } from './wait-for-verification-code';

interface SignUpJourney extends E2EOptions {
  readonly avatarName: string;
  readonly email: string;
  readonly password: string;
  readonly username: string;
}

export async function runSignUpIntoGame(
  page: Page,
  journey: Readonly<SignUpJourney>,
): Promise<void> {
  await page.goto('/signup');

  // hydration gate: the form's submit handler attaches only once React commits; an earlier click
  // falls back to the browser's native GET submit
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByLabel('Email').fill(journey.email);

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { exact: true, name: 'Signup' }).click();

  await expect(page).toHaveURL(/\/verify-otp/u);

  const code = await waitForVerificationCode(journey);

  await page.getByTestId('otp-input').pressSequentially(code);

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { exact: true, name: 'Verify' }).click();

  await expect(page).toHaveURL(/\/onboarding/u);

  await page.getByLabel('Username').fill(journey.username);
  await page.getByLabel('Name', { exact: true }).fill('Journey Account');
  await page.getByLabel('Password', { exact: true }).fill(journey.password);
  await page.getByLabel('Confirm Password').fill(journey.password);
  await page.getByText('Agree to terms').click();

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { name: 'Create an Account' }).click();

  await expect(page).toHaveURL(/\/avatars\/create$/u, { timeout: 20_000 });

  const nameField = page.getByLabel('Name', { exact: true });

  // the create-avatar form's client mount replaces the server-rendered markup, so a name typed
  // before the swap passes a value assertion yet submits as an empty form. An empty submit is
  // rejected server-side without creating anything, so the whole fill-and-submit cycle retries.
  await expect(async () => {
    if (new URL(page.url()).pathname !== '/explore') {
      await nameField.fill(journey.avatarName);

      await expect(nameField).toHaveValue(journey.avatarName, { timeout: 1000 });

      await page.getByRole('button', { name: 'Create Avatar' }).click();
    }

    await expect(page).toHaveURL(/\/explore$/u, { timeout: 5000 });
  }).toPass({ timeout: 20_000 });
}
