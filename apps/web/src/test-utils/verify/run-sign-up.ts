import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { E2EOptions } from '../test';
import { waitForHoneypotWindow } from './wait-for-honeypot-window';
import { waitForVerificationCode } from './wait-for-verification-code';

export interface SignUp extends E2EOptions {
  // the site's address, when it isn't the one that the config sets
  readonly origin?: string;
  readonly email: string;
  readonly password: string;
  readonly username: string;
}

export async function runSignUp(page: Page, signUp: Readonly<SignUp>): Promise<void> {
  await page.goto(`${signUp.origin ?? ''}/signup`);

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
