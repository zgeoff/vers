import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import type { SignUp } from './types';
import { waitForHoneypotWindow } from './wait-for-honeypot-window';
import { waitForVerificationCode } from './wait-for-verification-code';

export async function runSignUp(page: Page, signUp: Readonly<SignUp>): Promise<void> {
  const path = buildAuthHref('/signup', { redirect: signUp.returnPath });

  await page.goto(`${signUp.origin ?? ''}${path}`);

  // hydration gate: the form's submit handler attaches only once React commits; an earlier click
  // falls back to the browser's native GET submit
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByLabel('Email').fill(signUp.email);

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { exact: true, name: 'Signup' }).click();

  await expect(page).toHaveURL(/\/verify-otp/u);

  const code = await waitForVerificationCode(signUp);

  await page.getByTestId('otp-input').pressSequentially(code);

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { exact: true, name: 'Verify' }).click();

  await expect(page).toHaveURL(/\/onboarding/u);

  await page.getByLabel('Username').fill(signUp.username);
  await page.getByLabel('Name', { exact: true }).fill('Journey Account');
  await page.getByLabel('Password', { exact: true }).fill(signUp.password);
  await page.getByLabel('Confirm Password').fill(signUp.password);
  await page.getByText('Agree to terms').click();

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { name: 'Create an Account' }).click();
}
